from django.contrib.auth import get_user_model
from django.db.models import Count, Q
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.permissions import IsSystemOwner
from apps.organizations.models import Organization
from apps.organizations.serializers import OrganizationSerializer, VerificationRequestSerializer
from apps.organizations.models import OrganizationVerificationRequest
from apps.subscriptions.models import OrganizationSubscription, Plan, SubscriptionHistory
from apps.subscriptions.serializers import OrganizationSubscriptionSerializer
from apps.communications.models import EmailLog
from apps.communications.serializers import EmailLogSerializer
from apps.roles_permissions.models import AuditLog
from services.audit import log_action
from .pagination import paginate_queryset

User = get_user_model()


class OwnerDashboardView(APIView):
    """GET /api/owner/dashboard/ — owner summary stats."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.matches.models import Match
        from apps.contact.models import ContactRequest

        total_orgs = Organization.objects.count()
        suspended_orgs = Organization.objects.filter(is_active=False).count()
        orgs_without_sub = Organization.objects.filter(subscription__isnull=True).count()
        pending_verifications = Organization.objects.filter(
            verification_status=Organization.VerificationStatus.PENDING_VERIFICATION,
        ).count()

        # Support thread counts — only OPEN counts as unresolved
        total_support = ContactRequest.objects.count()
        open_support = ContactRequest.objects.filter(status=ContactRequest.Status.OPEN).count()

        data = {
            "total_organizations": total_orgs,
            "active_organizations": Organization.objects.filter(is_active=True).count(),
            "suspended_organizations": suspended_orgs,
            "total_users": User.objects.filter(is_system_owner=False).count(),
            "total_matches": Match.objects.count(),
            "active_subscriptions": OrganizationSubscription.objects.filter(
                status=OrganizationSubscription.Status.ACTIVE
            ).count(),
            "premium_organizations": OrganizationSubscription.objects.filter(
                plan__name="premium",
                status=OrganizationSubscription.Status.ACTIVE,
            ).count(),
            "orgs_without_subscription": orgs_without_sub,
            "pending_verifications": pending_verifications,
            "total_support_threads": total_support,
            "open_support_threads": open_support,
            "plans_summary": [],
            "recent_organizations": [],
            "recent_activity": [],
            "monthly_org_growth": [],
            "support_status_breakdown": [],
        }

        # ── Monthly org growth (last 6 months) ──
        six_months_ago = timezone.now() - timezone.timedelta(days=180)
        monthly_qs = (
            Organization.objects
            .filter(created_at__gte=six_months_ago)
            .annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        data["monthly_org_growth"] = [
            {"month": row["month"].strftime("%b %Y"), "count": row["count"]}
            for row in monthly_qs
        ]

        # ── Support status breakdown ──
        support_breakdown = (
            ContactRequest.objects
            .values("status")
            .annotate(count=Count("id"))
            .order_by("status")
        )
        data["support_status_breakdown"] = [
            {"status": row["status"], "count": row["count"]}
            for row in support_breakdown
        ]

        # Plan distribution
        plans = Plan.objects.annotate(
            org_count=Count("subscriptions")
        ).values("name", "display_name", "org_count")
        data["plans_summary"] = list(plans)

        # Recent organizations with member count and plan
        recent_orgs = Organization.objects.order_by("-created_at")[:10]
        for org in recent_orgs:
            plan_name = None
            try:
                plan_name = org.subscription.plan.display_name
            except Exception:
                pass
            data["recent_organizations"].append({
                "id": org.id,
                "name": org.name,
                "member_count": org.members.count(),
                "plan_name": plan_name or "Free",
                "created_at": org.created_at,
            })

        # Recent audit activity
        recent_logs = AuditLog.objects.select_related("actor").order_by("-created_at")[:5]
        for log in recent_logs:
            data["recent_activity"].append({
                "id": log.id,
                "actor": log.actor.username if log.actor else "System",
                "action": log.action,
                "action_label": OwnerAuditLogView._human_label(log.action),
                "action_category": OwnerAuditLogView._action_category(log.target_type),
                "summary": OwnerAuditLogView._clean_summary(log.action),
                "target_type": log.target_type,
                "created_at": log.created_at,
            })

        return Response(data)


class OwnerOrganizationListView(APIView):
    """GET /api/owner/organizations/ — list all organizations."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        orgs = Organization.objects.all().order_by('-created_at')

        search = request.query_params.get("search", "").strip()
        if search:
            orgs = orgs.filter(
                Q(name__icontains=search) | Q(slug__icontains=search)
            )

        status_filter = request.query_params.get("status", "").strip().lower()
        if status_filter == "active":
            orgs = orgs.filter(is_active=True)
        elif status_filter == "suspended":
            orgs = orgs.filter(is_active=False)

        return paginate_queryset(request, orgs, lambda qs: OrganizationSerializer(qs, many=True).data)


class OwnerOrganizationDetailView(APIView):
    """GET /api/owner/organizations/<pk>/ — org detail with members."""
    permission_classes = [IsSystemOwner]

    def get(self, request, pk):
        try:
            org = Organization.objects.get(pk=pk)
        except Organization.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        raw_members = User.objects.filter(organization=org)
        members = []
        for m in raw_members:
            members.append({
                "id": m.id,
                "username": m.username,
                "email": m.email,
                "first_name": m.first_name,
                "last_name": m.last_name,
                "is_active_member": m.is_active_member,
                "date_joined": m.date_joined,
            })

        sub = None
        try:
            sub = OrganizationSubscriptionSerializer(org.subscription).data
        except OrganizationSubscription.DoesNotExist:
            pass

        return Response({
            "organization": OrganizationSerializer(org).data,
            "owner_username": org.owner_user.username if org.owner_user else None,
            "owner_id": org.owner_user.pk if org.owner_user else None,
            "members": members,
            "subscription": sub,
        })


class OwnerOrganizationActionView(APIView):
    """POST /api/owner/organizations/<pk>/<action>/ — suspend, reactivate, or delete."""
    permission_classes = [IsSystemOwner]

    ALLOWED_ACTIONS = {"suspend", "reactivate", "delete"}

    def post(self, request, pk, action):
        if action not in self.ALLOWED_ACTIONS:
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            org = Organization.objects.get(pk=pk)
        except Organization.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if action == "suspend":
            org.is_active = False
            org.save(update_fields=["is_active"])
            log_action(
                action=AuditLog.Action.ORG_SUSPEND,
                actor=request.user,
                target_type="Organization",
                target_id=org.pk,
                target_label=org.name,
                request=request,
            )
            return Response({"detail": f"Organization '{org.name}' suspended."})

        if action == "reactivate":
            org.is_active = True
            org.save(update_fields=["is_active"])
            log_action(
                action=AuditLog.Action.ORG_REACTIVATE,
                actor=request.user,
                target_type="Organization",
                target_id=org.pk,
                target_label=org.name,
                request=request,
            )
            return Response({"detail": f"Organization '{org.name}' reactivated."})

        if action == "delete":
            from services.deletion import delete_organization
            org_name = org.name
            org_pk = org.pk
            summary = delete_organization(org, actor=request.user)
            log_action(
                action=AuditLog.Action.ORG_DELETE,
                actor=request.user,
                target_type="Organization",
                target_id=org_pk,
                target_label=org_name,
                metadata=summary,
                request=request,
            )
            return Response({"detail": f"Organization '{org_name}' and all associated data permanently deleted."})


class OwnerUserActionView(APIView):
    """POST /api/owner/users/<pk>/<action>/ — deactivate, reactivate, remove, delete."""
    permission_classes = [IsSystemOwner]

    ALLOWED_ACTIONS = {"deactivate", "reactivate", "remove", "delete"}

    def post(self, request, pk, action):
        if action not in self.ALLOWED_ACTIONS:
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=pk, is_system_owner=False)
        except User.DoesNotExist:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        if action == "deactivate":
            user.is_active_member = False
            user.save(update_fields=["is_active_member"])
            log_action(
                action=AuditLog.Action.USER_DEACTIVATE,
                actor=request.user,
                target_type="User",
                target_id=user.pk,
                target_label=user.username,
                request=request,
            )
            return Response({"detail": f"User '{user.username}' deactivated."})

        if action == "reactivate":
            user.is_active_member = True
            user.save(update_fields=["is_active_member"])
            log_action(
                action=AuditLog.Action.USER_REACTIVATE,
                actor=request.user,
                target_type="User",
                target_id=user.pk,
                target_label=user.username,
                request=request,
            )
            return Response({"detail": f"User '{user.username}' reactivated."})

        if action == "remove":
            org_name = user.organization.name if user.organization else "N/A"
            user.organization = None
            user.is_active_member = False
            user.save(update_fields=["organization", "is_active_member"])
            from apps.roles_permissions.models import UserRole
            UserRole.objects.filter(user=user).delete()
            log_action(
                action=AuditLog.Action.USER_REMOVE,
                actor=request.user,
                target_type="User",
                target_id=user.pk,
                target_label=f"{user.username} from {org_name}",
                request=request,
            )
            return Response({"detail": f"User '{user.username}' removed from organization."})

        if action == "delete":
            from services.deletion import delete_user
            username = user.username
            user_pk = user.pk
            try:
                summary = delete_user(user, actor=request.user)
            except ValueError as e:
                return Response({"detail": str(e)}, status=status.HTTP_409_CONFLICT)
            log_action(
                action=AuditLog.Action.USER_DELETE,
                actor=request.user,
                target_type="User",
                target_id=user_pk,
                target_label=username,
                metadata=summary,
                request=request,
            )
            return Response({"detail": summary})


class OwnerTransferOwnershipView(APIView):
    """POST /api/owner/organizations/<pk>/transfer-ownership/ — transfer org ownership."""
    permission_classes = [IsSystemOwner]

    def post(self, request, pk):
        try:
            org = Organization.objects.get(pk=pk)
        except Organization.DoesNotExist:
            return Response({"detail": "Organization not found."}, status=status.HTTP_404_NOT_FOUND)

        new_owner_id = request.data.get("new_owner_id")
        if not new_owner_id:
            return Response({"detail": "new_owner_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            new_owner = User.objects.get(pk=new_owner_id, organization=org, is_system_owner=False)
        except User.DoesNotExist:
            return Response(
                {"detail": "User not found or does not belong to this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        old_owner = org.owner_user
        from services.deletion import transfer_ownership
        transfer_ownership(org, new_owner)

        log_action(
            action=AuditLog.Action.ORG_TRANSFER_OWNERSHIP,
            actor=request.user,
            target_type="Organization",
            target_id=org.pk,
            target_label=org.name,
            old_state={"owner": old_owner.username if old_owner else None},
            new_state={"owner": new_owner.username},
            metadata={"old_owner_id": old_owner.pk if old_owner else None, "new_owner_id": new_owner.pk},
            request=request,
        )
        return Response({"detail": f"Ownership of '{org.name}' transferred to '{new_owner.username}'."})


class OwnerSubscriptionListView(APIView):
    """GET /api/owner/subscriptions/ — all organization subscriptions with payment info."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.subscriptions.models import PaymentRecord
        subs = OrganizationSubscription.objects.select_related("organization", "plan").all().order_by('-pk')
        # Lazy expiry check for all subscriptions
        for sub in subs:
            sub.check_expiry()

        def serialize(page_qs):
            data = OrganizationSubscriptionSerializer(page_qs, many=True).data
            # Annotate each subscription with latest payment info
            for item in data:
                org_id = item["organization"]
                latest_payment = PaymentRecord.objects.filter(
                    organization_id=org_id
                ).order_by("-created_at").first()
                if latest_payment:
                    item["latest_payment"] = {
                        "id": latest_payment.id,
                        "gateway": latest_payment.gateway,
                        "status": latest_payment.status,
                        "pidx": latest_payment.pidx,
                        "transaction_id": latest_payment.transaction_id,
                        "amount": latest_payment.amount,
                        "created_at": latest_payment.created_at,
                    }
                else:
                    item["latest_payment"] = None
            return data

        return paginate_queryset(request, subs, serialize)


class OwnerSubscriptionManageView(APIView):
    """PATCH /api/owner/subscriptions/<pk>/manage/ — change plan, status, or perform actions."""
    permission_classes = [IsSystemOwner]

    def patch(self, request, pk):
        try:
            sub = OrganizationSubscription.objects.select_related("organization", "plan").get(pk=pk)
        except OrganizationSubscription.DoesNotExist:
            return Response({"detail": "Subscription not found."}, status=status.HTTP_404_NOT_FOUND)

        from apps.subscriptions.services.subscription_service import (
            activate_premium, downgrade_to_free, renew_premium,
        )

        action = request.data.get("action")
        new_plan_id = request.data.get("plan_id")
        new_status = request.data.get("status")
        changes = []

        # ── Named actions (activate_premium, downgrade, renew) ──
        if action == "activate_premium":
            duration = int(request.data.get("duration_days", 365))
            notes = request.data.get("notes", "Activated by System Owner.")
            sub = activate_premium(sub.organization, performed_by=request.user, notes=notes, duration_days=duration)
            changes.append(f"Premium activated (expires {sub.expires_at.strftime('%Y-%m-%d')})")

        elif action == "downgrade":
            notes = request.data.get("notes", "Downgraded by System Owner.")
            sub = downgrade_to_free(sub.organization, performed_by=request.user, notes=notes)
            changes.append("Downgraded to Free")

        elif action == "renew":
            duration = int(request.data.get("duration_days", 365))
            notes = request.data.get("notes", "Renewed by System Owner.")
            sub = renew_premium(sub.organization, performed_by=request.user, notes=notes, duration_days=duration)
            changes.append(f"Premium renewed (expires {sub.expires_at.strftime('%Y-%m-%d')})")

        else:
            # ── Legacy: direct plan_id / status changes ──
            if new_plan_id is not None:
                try:
                    new_plan = Plan.objects.get(pk=new_plan_id, is_active=True)
                except Plan.DoesNotExist:
                    return Response({"detail": "Plan not found."}, status=status.HTTP_400_BAD_REQUEST)

                if new_plan.pk != sub.plan_id:
                    old_plan = sub.plan
                    sub.plan = new_plan
                    act = "upgraded" if new_plan.price > old_plan.price else "downgraded"
                    changes.append(f"Plan changed from {old_plan.display_name} to {new_plan.display_name}")

                    # If upgrading to premium, set expiry
                    if new_plan.name == "premium" and not sub.expires_at:
                        from django.utils import timezone as tz
                        sub.expires_at = tz.now() + __import__("datetime").timedelta(days=365)

                    # If downgrading to free, clear expiry
                    if new_plan.name == "free":
                        sub.expires_at = None

                    SubscriptionHistory.objects.create(
                        organization=sub.organization,
                        plan=new_plan,
                        action=act,
                        changed_by=request.user,
                        notes=f"Owner changed plan from {old_plan.display_name} to {new_plan.display_name}",
                    )

            if new_status is not None:
                valid_statuses = [c[0] for c in OrganizationSubscription.Status.choices]
                if new_status not in valid_statuses:
                    return Response(
                        {"detail": f"Invalid status. Choose from: {', '.join(valid_statuses)}"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if new_status != sub.status:
                    old_status = sub.get_status_display()
                    sub.status = new_status
                    new_display = sub.get_status_display()
                    changes.append(f"Status changed from {old_status} to {new_display}")
                    SubscriptionHistory.objects.create(
                        organization=sub.organization,
                        plan=sub.plan,
                        action=f"status_changed_{new_status}",
                        changed_by=request.user,
                        notes=f"Owner changed status from {old_status} to {new_display}",
                    )

            if not changes:
                return Response({"detail": "No changes provided."}, status=status.HTTP_400_BAD_REQUEST)

            sub.save()

        for change in changes:
            log_action(
                action=AuditLog.Action.SUBSCRIPTION_CHANGE,
                actor=request.user,
                target_type="Subscription",
                target_id=sub.pk,
                target_label=sub.organization.name,
                metadata={"change": change},
                request=request,
            )

        return Response(OrganizationSubscriptionSerializer(sub).data)


class OwnerUserListView(APIView):
    """GET /api/owner/users/ — all non-owner users."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        users = User.objects.filter(is_system_owner=False).select_related(
            "organization", "user_role__role"
        ).order_by('-date_joined')

        search = request.query_params.get("search", "").strip()
        if search:
            users = users.filter(
                Q(username__icontains=search) | Q(email__icontains=search) |
                Q(first_name__icontains=search) | Q(last_name__icontains=search)
            )

        def serialize(page_qs):
            data = []
            for u in page_qs:
                role_name = ""
                try:
                    role_name = u.user_role.role.name
                except Exception:
                    role_name = u.role

                data.append({
                    "id": u.id,
                    "username": u.username,
                    "email": u.email,
                    "first_name": u.first_name,
                    "last_name": u.last_name,
                    "phone": u.phone,
                    "organization_name": u.organization.name if u.organization else None,
                    "organization_id": u.organization.pk if u.organization else None,
                    "role_name": role_name,
                    "role": u.role,
                    "is_system_owner": u.is_system_owner,
                    "is_active_member": u.is_active_member,
                    "is_primary_owner": (
                        u.organization is not None and
                        u.organization.owner_user_id == u.pk
                    ),
                    "date_joined": u.date_joined,
                    "profile_picture_url": request.build_absolute_uri(u.profile_picture.url) if u.profile_picture else None,
                })
            return data

        return paginate_queryset(request, users, serialize)


class OwnerUserDetailView(APIView):
    """GET /api/owner/users/<pk>/ — single user detail with visibility enforcement."""
    permission_classes = [IsSystemOwner]

    def get(self, request, pk):
        try:
            u = User.objects.select_related("organization", "user_role__role").get(
                pk=pk, is_system_owner=False,
            )
        except User.DoesNotExist:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        role_name = ""
        try:
            role_name = u.user_role.role.name
        except Exception:
            role_name = u.role

        return Response({
            "id": u.id,
            "username": u.username,
            "email": u.email,
            "first_name": u.first_name,
            "last_name": u.last_name,
            "phone": u.phone,
            "organization_name": u.organization.name if u.organization else None,
            "organization_id": u.organization.pk if u.organization else None,
            "role_name": role_name,
            "role": u.role,
            "is_system_owner": u.is_system_owner,
            "is_active_member": u.is_active_member,
            "is_primary_owner": (
                u.organization is not None and
                u.organization.owner_user_id == u.pk
            ),
            "date_joined": u.date_joined,
            "profile_picture_url": request.build_absolute_uri(u.profile_picture.url) if u.profile_picture else None,
        })


class OwnerAuditLogView(APIView):
    """GET /api/owner/audit-logs/ — unified system audit logs with search & filters."""
    permission_classes = [IsSystemOwner]

    # Map target_type → UI category
    _CATEGORY_MAP = {
        "organization": "organization",
        "user": "user",
        "subscription": "subscription",
        "payment": "payment",
        "contactrequest": "support",
        "match": "match",
        "livesession": "match",
        "incident": "match",
        "team": "match",
        "invitation": "user",
    }

    @staticmethod
    def _action_category(target_type):
        return OwnerAuditLogView._CATEGORY_MAP.get(
            (target_type or "").lower(), "system"
        )

    @staticmethod
    def _extract_refs(metadata):
        """Extract pidx/txn from structured metadata."""
        if not metadata:
            return {}
        refs = {}
        if "pidx" in metadata:
            refs["pidx"] = metadata["pidx"]
        if "txn" in metadata:
            refs["txn"] = metadata["txn"]
        return refs

    def get(self, request):
        logs = AuditLog.objects.select_related(
            "actor", "actor__organization", "organization",
        ).order_by("-created_at")

        search = request.query_params.get("search", "").strip()
        if search:
            logs = logs.filter(
                Q(actor__username__icontains=search)
                | Q(action__icontains=search)
                | Q(target_type__icontains=search)
                | Q(target_label__icontains=search)
            )

        target_type = request.query_params.get("target_type", "").strip()
        if target_type:
            logs = logs.filter(target_type=target_type)

        action_filter = request.query_params.get("action", "").strip()
        if action_filter:
            logs = logs.filter(action=action_filter)

        actor = request.query_params.get("actor", "").strip()
        if actor:
            logs = logs.filter(actor__username=actor)

        date_from = request.query_params.get("date_from", "").strip()
        if date_from:
            logs = logs.filter(created_at__date__gte=date_from)

        date_to = request.query_params.get("date_to", "").strip()
        if date_to:
            logs = logs.filter(created_at__date__lte=date_to)

        def serialize(page_qs):
            v = OwnerAuditLogView
            return [
                {
                    "id": log.id,
                    "actor_username": log.actor.username if log.actor else None,
                    "actor_org": (
                        log.organization.name if log.organization
                        else (log.actor.organization.name if log.actor and log.actor.organization else None)
                    ),
                    "action": log.action,
                    "action_label": log.get_action_display(),
                    "action_category": v._action_category(log.target_type),
                    "summary": log.target_label or log.get_action_display(),
                    "tech_refs": v._extract_refs(log.metadata),
                    "group_key": (log.metadata or {}).get("pidx", ""),
                    "target_type": log.target_type,
                    "target_id": log.target_id,
                    "target_label": log.target_label,
                    "details": log.metadata,
                    "old_state": log.old_state,
                    "new_state": log.new_state,
                    "ip_address": log.ip_address,
                    "created_at": log.created_at,
                }
                for log in page_qs
            ]

        return paginate_queryset(request, logs, serialize)


class OwnerAuditLogFiltersView(APIView):
    """GET /api/owner/audit-logs/filters/ — distinct filter options for audit logs."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        target_types = list(
            AuditLog.objects.exclude(target_type="")
            .values_list("target_type", flat=True)
            .distinct()
            .order_by("target_type")
        )
        actions = [
            {"value": c[0], "label": c[1]}
            for c in AuditLog.Action.choices
        ]
        actors = list(
            AuditLog.objects.filter(actor__isnull=False)
            .values_list("actor__username", flat=True)
            .distinct()
            .order_by("actor__username")
        )
        return Response({
            "target_types": target_types,
            "actions": actions,
            "actors": actors,
        })


class OwnerEmailLogView(APIView):
    """GET /api/owner/email-logs/ — all sent emails."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        logs = EmailLog.objects.all().order_by('-created_at')
        return paginate_queryset(request, logs, lambda qs: EmailLogSerializer(qs, many=True).data)


class OwnerAnalyticsView(APIView):
    """GET /api/owner/analytics/ — aggregated analytics for the system owner."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.matches.models import Match
        from apps.contact.models import ContactRequest

        now = timezone.now()

        # ── Organization analytics ─────────────────────────────────────
        org_qs = Organization.objects.all()
        org_growth = list(
            org_qs.annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        org_analytics = {
            "total": org_qs.count(),
            "active": org_qs.filter(is_active=True).count(),
            "suspended": org_qs.filter(is_active=False).count(),
            "growth": [
                {"month": e["month"].strftime("%Y-%m"), "count": e["count"]}
                for e in org_growth
            ],
        }

        # ── User analytics ─────────────────────────────────────────────
        user_qs = User.objects.filter(is_system_owner=False)
        user_growth = list(
            user_qs.annotate(month=TruncMonth("date_joined"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        users_per_org = list(
            org_qs.annotate(member_count=Count("members"))
            .values("name", "member_count")
            .order_by("-member_count")[:10]
        )
        user_analytics = {
            "total": user_qs.count(),
            "active": user_qs.filter(is_active_member=True).count(),
            "inactive": user_qs.filter(is_active_member=False).count(),
            "growth": [
                {"month": e["month"].strftime("%Y-%m"), "count": e["count"]}
                for e in user_growth
            ],
            "top_orgs_by_members": list(users_per_org),
        }

        # ── Subscription analytics ─────────────────────────────────────
        sub_qs = OrganizationSubscription.objects.all()
        status_dist = list(
            sub_qs.values("status").annotate(count=Count("id")).order_by("status")
        )
        plan_dist = list(
            Plan.objects.annotate(org_count=Count("subscriptions"))
            .values("display_name", "price", "org_count")
            .order_by("-org_count")
        )
        subscription_analytics = {
            "total": sub_qs.count(),
            "by_status": [
                {"status": e["status"], "count": e["count"]} for e in status_dist
            ],
            "by_plan": [
                {
                    "plan": e["display_name"],
                    "price": str(e["price"]),
                    "org_count": e["org_count"],
                }
                for e in plan_dist
            ],
            "orgs_without_subscription": org_qs.filter(subscription__isnull=True).count(),
        }

        # ── Match analytics ────────────────────────────────────────────
        match_qs = Match.objects.all()
        match_by_status = list(
            match_qs.values("status").annotate(count=Count("id")).order_by("status")
        )
        match_growth = list(
            match_qs.annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        match_analytics = {
            "total": match_qs.count(),
            "by_status": [
                {"status": e["status"], "count": e["count"]} for e in match_by_status
            ],
            "growth": [
                {"month": e["month"].strftime("%Y-%m"), "count": e["count"]}
                for e in match_growth
            ],
        }

        # ── Support analytics ──────────────────────────────────────────
        contact_qs = ContactRequest.objects.all()
        support_analytics = {
            "total_requests": contact_qs.count(),
            "by_status": list(
                contact_qs.values("status").annotate(count=Count("id")).order_by("status")
            ),
        }

        return Response({
            "organizations": org_analytics,
            "users": user_analytics,
            "subscriptions": subscription_analytics,
            "matches": match_analytics,
            "support": support_analytics,
        })


# ─── Owner Verification Queue ───────────────────────────────────


class OwnerVerificationQueueView(APIView):
    """GET /api/owner/verifications/ — list verification requests for review."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        status_filter = request.query_params.get("status", "")
        qs = OrganizationVerificationRequest.objects.select_related(
            "organization", "submitted_by", "reviewed_by",
        ).order_by("-created_at")

        if status_filter:
            qs = qs.filter(status=status_filter)

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(organization__name__icontains=search) |
                Q(submitted_by__username__icontains=search)
            )

        return paginate_queryset(
            request, qs,
            lambda rows: VerificationRequestSerializer(
                rows, many=True, context={"request": request}
            ).data,
        )


class OwnerVerificationDetailView(APIView):
    """GET /api/owner/verifications/<pk>/ — single verification request detail."""
    permission_classes = [IsSystemOwner]

    def get(self, request, pk):
        try:
            vr = OrganizationVerificationRequest.objects.select_related(
                "organization", "submitted_by", "reviewed_by",
            ).get(pk=pk)
        except OrganizationVerificationRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        data = VerificationRequestSerializer(vr, context={"request": request}).data
        data["organization_detail"] = OrganizationSerializer(vr.organization).data
        return Response(data)


class OwnerVerificationActionView(APIView):
    """POST /api/owner/verifications/<pk>/<action>/ — approve or reject."""
    permission_classes = [IsSystemOwner]

    ALLOWED_ACTIONS = {"approve", "reject"}

    def post(self, request, pk, action):
        if action not in self.ALLOWED_ACTIONS:
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            vr = OrganizationVerificationRequest.objects.select_related(
                "organization",
            ).get(pk=pk)
        except OrganizationVerificationRequest.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if vr.status != OrganizationVerificationRequest.Status.PENDING:
            return Response(
                {"detail": "This request has already been reviewed."},
                status=status.HTTP_409_CONFLICT,
            )

        org = vr.organization

        if action == "approve":
            vr.status = OrganizationVerificationRequest.Status.APPROVED
            vr.reviewed_by = request.user
            vr.reviewed_at = timezone.now()
            vr.review_note = request.data.get("review_note", "")
            vr.save(update_fields=[
                "status", "reviewed_by", "reviewed_at", "review_note", "updated_at",
            ])

            org.verification_status = Organization.VerificationStatus.VERIFIED
            org.access_status = Organization.AccessStatus.ACTIVE
            org.verified_at = timezone.now()
            org.verified_by = request.user
            org.rejection_reason = ""
            org.save(update_fields=[
                "verification_status", "access_status",
                "verified_at", "verified_by", "rejection_reason", "updated_at",
            ])

            log_action(
                action=AuditLog.Action.ORG_VERIFY_APPROVE,
                actor=request.user,
                target_type="Organization",
                target_id=org.pk,
                target_label=org.name,
                request=request,
            )

            return Response({"detail": f"Organization '{org.name}' verified and activated."})

        if action == "reject":
            reason = request.data.get("review_note", "")
            vr.status = OrganizationVerificationRequest.Status.REJECTED
            vr.reviewed_by = request.user
            vr.reviewed_at = timezone.now()
            vr.review_note = reason
            vr.save(update_fields=[
                "status", "reviewed_by", "reviewed_at", "review_note", "updated_at",
            ])

            org.verification_status = Organization.VerificationStatus.REJECTED
            org.access_status = Organization.AccessStatus.RESTRICTED
            org.rejection_reason = reason
            org.save(update_fields=[
                "verification_status", "access_status",
                "rejection_reason", "updated_at",
            ])

            log_action(
                action=AuditLog.Action.ORG_VERIFY_REJECT,
                actor=request.user,
                target_type="Organization",
                target_id=org.pk,
                target_label=org.name,
                metadata={"reason": reason},
                request=request,
            )

            return Response({"detail": f"Verification for '{org.name}' rejected."})


# ─── Owner Billing / Invoices ───────────────────────────────────


class OwnerInvoiceListView(APIView):
    """GET /api/owner/invoices/ — all invoices across organizations."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.subscriptions.models import Invoice
        from apps.subscriptions.serializers import InvoiceSerializer

        invoices = Invoice.objects.select_related("organization").order_by("-issued_at")

        # Filters
        search = request.query_params.get("search", "").strip()
        if search:
            from django.db.models import Q
            invoices = invoices.filter(
                Q(invoice_number__icontains=search)
                | Q(organization__name__icontains=search)
            )

        status_filter = request.query_params.get("status", "").strip()
        if status_filter:
            invoices = invoices.filter(status=status_filter)

        return paginate_queryset(
            request, invoices,
            lambda qs: InvoiceSerializer(qs, many=True).data,
        )


class OwnerInvoiceDownloadView(APIView):
    """GET /api/owner/invoices/<pk>/download/ — download any invoice PDF."""
    permission_classes = [IsSystemOwner]

    def get(self, request, pk):
        from django.http import FileResponse
        from apps.subscriptions.models import Invoice

        try:
            invoice = Invoice.objects.get(pk=pk)
        except Invoice.DoesNotExist:
            return Response({"detail": "Invoice not found."}, status=status.HTTP_404_NOT_FOUND)

        if not invoice.pdf_file or not invoice.pdf_file.name:
            try:
                from apps.subscriptions.services.invoice_service import generate_invoice_pdf
                generate_invoice_pdf(invoice)
                invoice.refresh_from_db()
            except Exception:
                return Response({"detail": "Invoice PDF not available."}, status=status.HTTP_404_NOT_FOUND)

        try:
            return FileResponse(
                invoice.pdf_file.open("rb"),
                content_type="application/pdf",
                as_attachment=True,
                filename=f"{invoice.invoice_number}.pdf",
            )
        except FileNotFoundError:
            return Response({"detail": "Invoice PDF file missing."}, status=status.HTTP_404_NOT_FOUND)


class OwnerBillingOverviewView(APIView):
    """GET /api/owner/billing/ — billing summary stats across all orgs."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.subscriptions.models import Invoice, PaymentRecord
        from django.db.models import Sum

        total_invoices = Invoice.objects.count()
        total_revenue_paisa = Invoice.objects.filter(
            status=Invoice.Status.PAID
        ).aggregate(total=Sum("amount"))["total"] or 0
        total_payments = PaymentRecord.objects.filter(
            status=PaymentRecord.Status.COMPLETED
        ).count()

        # Recent invoices
        recent = Invoice.objects.select_related("organization").order_by("-issued_at")[:5]
        recent_data = [
            {
                "id": inv.id,
                "invoice_number": inv.invoice_number,
                "organization_name": inv.organization.name,
                "plan_name": inv.plan_name,
                "amount": inv.amount,
                "amount_display": f"Rs. {inv.amount / 100:,.2f}",
                "status": inv.status,
                "issued_at": inv.issued_at,
            }
            for inv in recent
        ]

        return Response({
            "total_invoices": total_invoices,
            "total_revenue": f"Rs. {total_revenue_paisa / 100:,.2f}",
            "total_revenue_paisa": total_revenue_paisa,
            "total_completed_payments": total_payments,
            "recent_invoices": recent_data,
        })
