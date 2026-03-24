import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import models
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.permissions import IsSystemOwner
from apps.roles_permissions.utils import get_user_organization
from apps.owner_portal.pagination import paginate_queryset
from .models import ContactRequest, ContactReply
from .serializers import (
    ContactRequestCreateSerializer,
    ContactRequestSerializer,
    ContactRequestDetailSerializer,
    ContactRequestStatusSerializer,
    ContactReplyCreateSerializer,
    ContactReplySerializer,
)

logger = logging.getLogger(__name__)
User = get_user_model()


# ─── Category metadata (served to frontend) ────────────────────

ORG_CATEGORIES = [
    {"value": c.value, "label": c.label}
    for c in ContactRequest.OrgCategory
]
SUPPORT_CATEGORIES = [
    {"value": c.value, "label": c.label}
    for c in ContactRequest.SupportCategory
]

FOULPRAISAL_SUPPORT = settings.FOULPRAISAL_SUPPORT


class ContactInfoView(APIView):
    """
    GET /api/contact/info/
    Return contact info and categories based on the caller's role.

    Public / guest:
      - foulpraisal_support info only
      - support categories

    Authenticated org member:
      - foulpraisal_support info
      - org_contact (primary admin name/email/phone for their org)
      - both category lists
    """
    permission_classes = (permissions.AllowAny,)
    authentication_classes = []  # allow unauthenticated

    def get(self, request):
        from rest_framework_simplejwt.authentication import JWTAuthentication

        # Try to authenticate (optional)
        user = None
        try:
            auth_result = JWTAuthentication().authenticate(request)
            if auth_result:
                user = auth_result[0]
        except Exception:
            pass

        data = {
            "foulpraisal_support": FOULPRAISAL_SUPPORT,
            "support_categories": SUPPORT_CATEGORIES,
        }

        if user and user.is_authenticated:
            # Include user role so frontend can determine which view to show
            try:
                data["user_role"] = user.user_role.role.name
            except Exception:
                data["user_role"] = user.role

            org = get_user_organization(user)
            if org:
                # Org admins should NOT see their own org contact — they ARE the contact
                is_org_admin = data["user_role"] == "org_admin"
                if not is_org_admin:
                    org_admin = _get_org_primary_contact(org)
                    resolved_email, _ = resolve_org_contact_email(org)
                    data["org_contact"] = {
                        "organization_name": org.name,
                        "contact_name": org_admin["name"] if org_admin else "",
                        "contact_email": resolved_email or "",
                        "contact_phone": org.contact_phone or (org_admin.get("phone", "") if org_admin else ""),
                        "contact_address": org.contact_address or "",
                        "contact_role": "Organization Admin",
                        "preferred_contact_method": org_admin.get("preferred_contact_method", "email") if org_admin else "email",
                    }
                    data["org_categories"] = ORG_CATEGORIES

        return Response(data)


class SubmitContactRequestView(APIView):
    """
    POST /api/contact/submit/
    Submit a contact/support request.

    Enforcement:
      - Guests → target_type must be PRODUCT_SUPPORT
      - Authenticated without org → target_type must be PRODUCT_SUPPORT
      - Authenticated with org → can submit ORG_ADMIN or PRODUCT_SUPPORT
      - ORG_ADMIN target scoped to sender's own org
    """
    permission_classes = (permissions.AllowAny,)
    authentication_classes = []

    def post(self, request):
        from rest_framework_simplejwt.authentication import JWTAuthentication

        # Try to authenticate (optional)
        try:
            auth_result = JWTAuthentication().authenticate(request)
            if auth_result:
                request.user = auth_result[0]
        except Exception:
            pass

        serializer = ContactRequestCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        contact_req = serializer.save()

        # Attempt email notification (non-blocking)
        _send_contact_notification(contact_req)

        return Response(
            {"detail": "Your message has been sent successfully. We'll get back to you soon."},
            status=status.HTTP_201_CREATED,
        )


class MyContactRequestsView(APIView):
    """
    GET /api/contact/my-requests/
    List contact requests submitted by the current user.
    Exempt from org-suspension check so suspended users can still view their support history.
    """
    # Override default to remove OrgNotSuspended — suspended users need access
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        qs = ContactRequest.objects.filter(sender=request.user).annotate(
            reply_count=models.Count("replies")
        ).order_by('-created_at')

        def serialize(page_qs):
            data = ContactRequestSerializer(page_qs, many=True).data
            for item, obj in zip(data, page_qs):
                item["reply_count"] = obj.reply_count
            return data

        return paginate_queryset(request, qs, serialize)


class OrgContactRequestsView(APIView):
    """
    GET /api/contact/org-requests/
    List contact requests targeted at ORG_ADMIN for the current user's org.
    Only visible to org_admin role.
    Exempt from org-suspension — support remains accessible.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.roles_permissions.utils import user_has_permission

        if not user_has_permission(request.user, "members.view"):
            return Response(
                {"detail": "Permission denied."},
                status=status.HTTP_403_FORBIDDEN,
            )

        org = get_user_organization(request.user)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        qs = ContactRequest.objects.filter(
            target_type=ContactRequest.TargetType.ORG_ADMIN,
            sender_organization=org,
        ).annotate(reply_count=models.Count("replies")).order_by('-created_at')

        def serialize(page_qs):
            data = ContactRequestSerializer(page_qs, many=True).data
            for item, obj in zip(data, page_qs):
                item["reply_count"] = obj.reply_count
            return data

        return paginate_queryset(request, qs, serialize)


class OrgContactRequestStatusView(APIView):
    """
    PATCH /api/contact/org-requests/<pk>/status/
    Org admin updates the status of an org-targeted contact request.
    Exempt from org-suspension — support remains accessible.
    """
    permission_classes = [permissions.IsAuthenticated]

    def patch(self, request, pk):
        from apps.roles_permissions.utils import user_has_permission

        if not user_has_permission(request.user, "members.view"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        org = get_user_organization(request.user)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        try:
            contact_req = ContactRequest.objects.get(
                pk=pk,
                target_type=ContactRequest.TargetType.ORG_ADMIN,
                sender_organization=org,
            )
        except ContactRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = ContactRequestStatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        contact_req.status = ser.validated_data["status"]
        contact_req.save(update_fields=["status", "updated_at"])
        return Response(ContactRequestSerializer(contact_req).data)


class OwnerContactRequestsView(APIView):
    """
    GET /api/contact/owner-requests/
    List all PRODUCT_SUPPORT contact requests. System owner only.
    """
    permission_classes = [IsSystemOwner]

    def get(self, request):
        qs = ContactRequest.objects.filter(
            target_type=ContactRequest.TargetType.PRODUCT_SUPPORT,
        ).annotate(reply_count=models.Count("replies")).order_by('-created_at')

        def serialize(page_qs):
            data = ContactRequestSerializer(page_qs, many=True).data
            for item, obj in zip(data, page_qs):
                item["reply_count"] = obj.reply_count
            return data

        return paginate_queryset(request, qs, serialize)


class OwnerAllContactRequestsView(APIView):
    """
    GET /api/contact/owner-all/
    List ALL contact requests (both types). System owner only.
    """
    permission_classes = [IsSystemOwner]

    def get(self, request):
        qs = ContactRequest.objects.all().annotate(
            reply_count=models.Count("replies")
        ).order_by('-created_at')

        def serialize(page_qs):
            data = ContactRequestSerializer(page_qs, many=True).data
            for item, obj in zip(data, page_qs):
                item["reply_count"] = obj.reply_count
            return data

        return paginate_queryset(request, qs, serialize)


class OwnerContactRequestStatusView(APIView):
    """
    PATCH /api/contact/owner-requests/<pk>/status/
    System owner updates the status of any contact request.
    """
    permission_classes = [IsSystemOwner]

    def patch(self, request, pk):
        try:
            contact_req = ContactRequest.objects.get(pk=pk)
        except ContactRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = ContactRequestStatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        contact_req.status = ser.validated_data["status"]
        contact_req.save(update_fields=["status", "updated_at"])
        return Response(ContactRequestSerializer(contact_req).data)


# ─── Helpers ──────────────────────────────────────────────────


def _get_org_primary_contact(org):
    """
    Derive the primary Organization Admin for an org.
    Returns dict with name/email/phone/preferred_contact_method or None.
    Respects contact_phone_visible preference.
    """
    from apps.roles_permissions.models import UserRole

    admin_assignment = (
        UserRole.objects.filter(
            role__name="org_admin",
            user__organization=org,
            user__is_active_member=True,
        )
        .select_related("user")
        .first()
    )
    if admin_assignment:
        u = admin_assignment.user
        phone = ""
        if getattr(u, "contact_phone_visible", True):
            phone = getattr(u, "phone", "") or ""
        return {
            "name": u.get_full_name() or u.username,
            "email": u.email,
            "phone": phone,
            "preferred_contact_method": getattr(u, "preferred_contact_method", "email"),
        }
    return None


def resolve_org_contact_email(org):
    """
    Single source-of-truth resolver for organization-targeted email.

    Priority:
      1. org.contact_email  (Organization Settings contact email)
      2. org admin user.email (personal profile email as fallback)

    Returns (email, used_org_contact_email: bool) or (None, False).
    """
    if org.contact_email:
        return org.contact_email, True

    admin = _get_org_primary_contact(org)
    if admin and admin.get("email"):
        return admin["email"], False

    return None, False


def _send_contact_notification(contact_req):
    """
    Send email notification for a contact request (non-blocking).
    For ORG_ADMIN targets: routes to org contact email (fallback: admin personal).
    For PRODUCT_SUPPORT targets: emails the support address.
    """
    from django.conf import settings as django_settings
    from django.core.mail import send_mail
    from apps.communications.models import EmailLog

    if not getattr(django_settings, "EMAIL_HOST_USER", ""):
        logger.debug("Email not configured — skipping contact notification.")
        return

    recipient = None
    used_org_email = False
    try:
        if contact_req.target_type == ContactRequest.TargetType.PRODUCT_SUPPORT:
            recipient = FOULPRAISAL_SUPPORT["email"]
        else:
            # ORG_ADMIN — use org contact email, fallback to admin personal
            org = contact_req.sender_organization
            if not org:
                logger.warning("Contact request %s has ORG_ADMIN target but no org.", contact_req.pk)
                return
            recipient, used_org_email = resolve_org_contact_email(org)
            if not recipient:
                logger.error(
                    "No contact email for org %s (id=%s). Neither org contact_email nor admin email available.",
                    org.name, org.pk,
                )
                return
            logger.info(
                "Org contact resolved for thread %s: email=%s, source=%s, org=%s",
                contact_req.pk, recipient,
                "org_contact_email" if used_org_email else "admin_personal_email",
                org.name,
            )

        org_label = ""
        if contact_req.sender_organization:
            org_label = f" [{contact_req.sender_organization.name}]"

        subject = f"[Foulpraisal Contact]{org_label} {contact_req.subject}"
        body = (
            f"From: {contact_req.sender_name} ({contact_req.sender_email})\n"
            f"Role: {contact_req.sender_role or 'Guest'}\n"
            f"Category: {contact_req.category}\n"
            f"Target: {contact_req.get_target_type_display()}\n\n"
            f"{contact_req.message}\n"
        )

        send_mail(
            subject=subject,
            message=body,
            from_email=getattr(django_settings, "DEFAULT_FROM_EMAIL", "noreply@foulpraisal.com"),
            recipient_list=[recipient],
            fail_silently=False,
        )

        EmailLog.objects.create(
            recipient_email=recipient,
            subject=subject,
            email_type="contact_notification",
            status=EmailLog.Status.SENT,
            related_object_type="contact_request",
            related_object_id=contact_req.pk,
            sent_by=contact_req.sender,
            metadata=f"source={'org_contact_email' if used_org_email else 'admin_personal_email'}" if contact_req.target_type != ContactRequest.TargetType.PRODUCT_SUPPORT else "",
        )
        logger.info("Contact notification sent to %s", recipient)

    except Exception as exc:
        logger.error("Failed to send contact notification: %s", exc)
        try:
            EmailLog.objects.create(
                recipient_email=recipient or "unknown",
                subject=locals().get("subject", contact_req.subject),
                email_type="contact_notification",
                status=EmailLog.Status.FAILED,
                error_message=str(exc),
                related_object_type="contact_request",
                related_object_id=contact_req.pk,
                sent_by=contact_req.sender,
            )
        except Exception:
            pass


# ─── Thread Detail, Reply & Delete Views ─────────────────────


class ContactRequestDeleteView(APIView):
    """
    DELETE /api/contact/requests/<pk>/
    Delete a contact request and all its replies.
    - Sender can delete their own request (any status).
    - Org admin can delete ORG_ADMIN-targeted requests in their org.
    - System owner can delete any request.
    """
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, pk):
        try:
            contact_req = ContactRequest.objects.get(pk=pk)
        except ContactRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        user = request.user
        if not self._can_delete(user, contact_req):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        subject = contact_req.subject
        target_type = contact_req.target_type
        req_id = contact_req.pk

        contact_req.delete()  # CASCADE removes replies

        # Audit log
        from apps.owner_portal.models import AuditLog
        AuditLog.objects.create(
            actor=user,
            action=f"Deleted support request '{subject}'",
            target_type="contact_request",
            target_id=req_id,
            details={"target_type": target_type},
        )

        return Response({"detail": "Request deleted."}, status=status.HTTP_200_OK)

    def _can_delete(self, user, contact_req):
        if getattr(user, "is_system_owner", False):
            return True
        if contact_req.sender_id == user.id:
            return True
        if contact_req.target_type == ContactRequest.TargetType.ORG_ADMIN:
            from apps.roles_permissions.utils import user_has_permission
            if (
                user.organization_id
                and contact_req.sender_organization_id == user.organization_id
                and user_has_permission(user, "members.view")
            ):
                return True
        return False


class ContactRequestDetailView(APIView):
    """
    GET /api/contact/requests/<pk>/
    Retrieve a contact request with all replies.
    Accessible by the original sender, the org admin (for ORG_ADMIN type), or system owner.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        try:
            contact_req = ContactRequest.objects.prefetch_related("replies").get(pk=pk)
        except ContactRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not self._can_access(request.user, contact_req):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        return Response(ContactRequestDetailSerializer(contact_req).data)

    def _can_access(self, user, contact_req):
        if getattr(user, "is_system_owner", False):
            return True
        if contact_req.sender_id == user.id:
            return True
        if contact_req.target_type == ContactRequest.TargetType.ORG_ADMIN:
            from apps.roles_permissions.utils import user_has_permission
            if (
                user.organization_id
                and contact_req.sender_organization_id == user.organization_id
                and user_has_permission(user, "members.view")
            ):
                return True
        return False


class ContactRequestReplyView(APIView):
    """
    POST /api/contact/requests/<pk>/reply/
    Add a reply to a contact request.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            contact_req = ContactRequest.objects.get(pk=pk)
        except ContactRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        user = request.user
        author_role = self._get_author_role(user, contact_req)
        if author_role is None:
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        ser = ContactReplyCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        reply = ContactReply.objects.create(
            request=contact_req,
            author=user,
            author_name=user.get_full_name() or user.username,
            author_role=author_role,
            message=ser.validated_data["message"],
        )

        # Auto-update status to IN_PROGRESS if still OPEN
        if contact_req.status == ContactRequest.Status.OPEN:
            contact_req.status = ContactRequest.Status.IN_PROGRESS
            contact_req.save(update_fields=["status", "updated_at"])

        # Audit log
        from apps.owner_portal.models import AuditLog
        AuditLog.objects.create(
            actor=user,
            action=f"Replied to support request '{contact_req.subject}'",
            target_type="contact_request",
            target_id=contact_req.pk,
            details={"author_role": author_role, "reply_id": reply.pk},
        )

        # Send email notification
        _send_reply_notification(contact_req, reply, user)

        return Response(
            ContactReplySerializer(reply).data,
            status=status.HTTP_201_CREATED,
        )

    def _get_author_role(self, user, contact_req):
        if getattr(user, "is_system_owner", False):
            return "Foulpraisal Support"
        if contact_req.sender_id == user.id:
            return contact_req.sender_role or "Member"
        if contact_req.target_type == ContactRequest.TargetType.ORG_ADMIN:
            from apps.roles_permissions.utils import user_has_permission
            if (
                user.organization_id
                and contact_req.sender_organization_id == user.organization_id
                and user_has_permission(user, "members.view")
            ):
                return "Organization Admin"
        return None


def _send_reply_notification(contact_req, reply, replier):
    """Send email notification when a reply is posted."""
    from django.conf import settings as django_settings
    from django.core.mail import send_mail
    from apps.communications.models import EmailLog

    if not getattr(django_settings, "EMAIL_HOST_USER", ""):
        logger.debug("Email not configured — skipping reply notification.")
        return

    # Determine recipient and subject
    used_org_email = False
    if replier.id == contact_req.sender_id:
        if contact_req.target_type == ContactRequest.TargetType.PRODUCT_SUPPORT:
            recipient_email = FOULPRAISAL_SUPPORT["email"]
            subject = f"Reply to support message: {contact_req.subject}"
        else:
            org = contact_req.sender_organization
            if not org:
                return
            recipient_email, used_org_email = resolve_org_contact_email(org)
            if not recipient_email:
                logger.error(
                    "No contact email for org %s (id=%s) on reply to thread %s.",
                    org.name, org.pk, contact_req.pk,
                )
                return
            logger.info(
                "Reply notification routed to %s (source=%s) for thread %s",
                recipient_email,
                "org_contact_email" if used_org_email else "admin_personal_email",
                contact_req.pk,
            )
            subject = f"Reply from member: {contact_req.subject}"
        body_prefix = f"New reply on: {contact_req.subject}"
    else:
        recipient_email = contact_req.sender_email
        if contact_req.target_type == ContactRequest.TargetType.PRODUCT_SUPPORT:
            subject = "Reply to your Foulpraisal support message"
            body_prefix = "Foulpraisal Support has replied to your support message."
        else:
            subject = "Reply from your organization administrator"
            body_prefix = "Your organization administrator has replied to your support message."

    body = (
        f"{body_prefix}\n\n"
        f"Subject: {contact_req.subject}\n"
        f"Reply from: {reply.author_name}\n\n"
        f"{reply.message}\n\n"
        f"Log in to Foulpraisal to view the full conversation."
    )

    try:
        send_mail(
            subject=subject,
            message=body,
            from_email=getattr(django_settings, "DEFAULT_FROM_EMAIL", "noreply@foulpraisal.com"),
            recipient_list=[recipient_email],
            fail_silently=False,
        )
        reply.email_sent = True
        reply.save(update_fields=["email_sent"])

        EmailLog.objects.create(
            recipient_email=recipient_email,
            subject=subject,
            email_type="reply_notification",
            status=EmailLog.Status.SENT,
            related_object_type="contact_reply",
            related_object_id=reply.pk,
            sent_by=replier,
            metadata=f"source={'org_contact_email' if used_org_email else 'admin_personal_email'}" if used_org_email else "",
        )
        logger.info("Reply notification sent to %s", recipient_email)
    except Exception as exc:
        logger.error("Failed to send reply notification: %s", exc)
        try:
            EmailLog.objects.create(
                recipient_email=recipient_email,
                subject=subject,
                email_type="reply_notification",
                status=EmailLog.Status.FAILED,
                error_message=str(exc),
                related_object_type="contact_reply",
                related_object_id=reply.pk,
                sent_by=replier,
            )
        except Exception:
            pass
