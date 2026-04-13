import logging
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.communications.services import send_invitation_email, send_otp_email
from apps.roles_permissions.decorators import permission_required
from apps.roles_permissions.models import Role, UserRole
from apps.roles_permissions.permissions import OrgAccessActive
from services.otp import generate_code
from .models import Invitation, InvitationOTP
from .serializers import (
    InvitationSerializer,
    CreateInvitationSerializer,
    AcceptInvitationSerializer,
    InvitationTokenInfoSerializer,
    VerifyOTPSerializer,
)

User = get_user_model()
logger = logging.getLogger(__name__)


class InvitationListView(APIView):
    """GET /api/invitations/ — list invitations for current org."""

    @permission_required("members.view")
    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        invitations = Invitation.objects.filter(organization=org).select_related(
            "role", "invited_by", "organization"
        )
        return Response(InvitationSerializer(invitations, many=True).data)


class CreateInvitationView(APIView):
    """POST /api/invitations/create/ — org admin invites a user."""
    permission_classes = [OrgAccessActive]

    @permission_required("members.invite")
    def post(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        serializer = CreateInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        # Validate role exists and is not a system role
        try:
            role = Role.objects.get(pk=data["role_id"], is_system_role=False)
        except Role.DoesNotExist:
            return Response(
                {"detail": "Invalid role."}, status=status.HTTP_400_BAD_REQUEST
            )

        # One Org Admin enforcement — cannot invite as org_admin if one already exists
        if role.name == "org_admin":
            existing_admin = UserRole.objects.filter(
                role__name="org_admin",
                user__organization=org,
                user__is_active_member=True,
            ).exists()
            if existing_admin:
                return Response(
                    {"detail": "This organization already has an Organization Admin. Only one is allowed."},
                    status=status.HTTP_409_CONFLICT,
                )
            # Also check pending invitations for org_admin
            pending_admin_invite = Invitation.objects.filter(
                organization=org,
                role__name="org_admin",
                status=Invitation.Status.PENDING,
            ).exists()
            if pending_admin_invite:
                return Response(
                    {"detail": "A pending invitation for Organization Admin already exists."},
                    status=status.HTTP_409_CONFLICT,
                )

        # Check for existing pending invite
        existing = Invitation.objects.filter(
            organization=org,
            email=data["email"],
            status=Invitation.Status.PENDING,
        ).first()
        if existing:
            return Response(
                {"detail": "A pending invitation already exists for this email."},
                status=status.HTTP_409_CONFLICT,
            )

        # Check if user already exists in this org
        if User.objects.filter(email=data["email"], organization=org).exists():
            return Response(
                {"detail": "A user with this email is already in your organization."},
                status=status.HTTP_409_CONFLICT,
            )

        invitation = Invitation.objects.create(
            organization=org,
            email=data["email"],
            name=data.get("name", ""),
            role=role,
            invited_by=request.user,
        )

        from services.audit import log_action
        from apps.roles_permissions.models import AuditLog
        log_action(
            action=AuditLog.Action.INVITATION_SENT,
            actor=request.user,
            target_type="Invitation",
            target_id=invitation.pk,
            target_label=data["email"],
            metadata={"organization": org.name, "role": role.name},
            request=request,
        )

        # Send actual email
        try:
            send_invitation_email(invitation)
        except Exception as exc:
            logger.error("Failed to send invitation email to %s: %s", data["email"], exc)
            # Don't fail the invite creation — email can be resent
            return Response(
                {
                    **InvitationSerializer(invitation).data,
                    "email_warning": "Invitation created but email failed to send. You can resend it.",
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(InvitationSerializer(invitation).data, status=status.HTTP_201_CREATED)


class ResendInvitationView(APIView):
    """POST /api/invitations/<pk>/resend/ — resend invitation email."""

    @permission_required("members.invite")
    def post(self, request, pk):
        org = request.user.organization
        try:
            invitation = Invitation.objects.get(pk=pk, organization=org, status=Invitation.Status.PENDING)
        except Invitation.DoesNotExist:
            return Response({"detail": "Invitation not found."}, status=status.HTTP_404_NOT_FOUND)

        if invitation.is_expired:
            return Response(
                {"detail": "Invitation has expired. Create a new one."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            send_invitation_email(invitation)
        except Exception as exc:
            logger.error("Failed to resend invitation email: %s", exc)
            return Response(
                {"detail": "Failed to send email. Check email configuration."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({"detail": "Invitation email resent."})


class RevokeInvitationView(APIView):
    """POST /api/invitations/<pk>/revoke/ — revoke a pending invitation."""

    @permission_required("members.invite")
    def post(self, request, pk):
        org = request.user.organization
        try:
            invitation = Invitation.objects.get(pk=pk, organization=org, status=Invitation.Status.PENDING)
        except Invitation.DoesNotExist:
            return Response({"detail": "Invitation not found."}, status=status.HTTP_404_NOT_FOUND)

        invitation.status = Invitation.Status.REVOKED
        invitation.save(update_fields=["status"])

        from services.audit import log_action
        from apps.roles_permissions.models import AuditLog
        log_action(
            action=AuditLog.Action.INVITATION_REVOKED,
            actor=request.user,
            target_type="Invitation",
            target_id=invitation.pk,
            target_label=invitation.email,
            metadata={"organization": org.name},
            request=request,
        )
        return Response({"detail": "Invitation revoked."})


class InvitationInfoView(APIView):
    """GET /api/invitations/accept/<token>/ — get invite info for accept page (public)."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, token):
        try:
            invitation = Invitation.objects.select_related("organization", "role").get(token=token)
        except Invitation.DoesNotExist:
            return Response({"detail": "Invalid invitation link."}, status=status.HTTP_404_NOT_FOUND)

        if invitation.is_expired:
            return Response({"detail": "This invitation has expired."}, status=status.HTTP_410_GONE)
        if invitation.status != Invitation.Status.PENDING:
            return Response(
                {"detail": f"This invitation has already been {invitation.status}."},
                status=status.HTTP_410_GONE,
            )

        return Response(InvitationTokenInfoSerializer(invitation, context={"request": request}).data)


class AcceptInvitationView(APIView):
    """
    POST /api/invitations/accept/<token>/confirm/
    Step 1 of 2: Validate form data, generate OTP, send to invitee's email.
    Does NOT create the user account — that happens after OTP verification.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, token):
        try:
            invitation = Invitation.objects.select_related("organization", "role").get(token=token)
        except Invitation.DoesNotExist:
            return Response({"detail": "Invalid invitation link."}, status=status.HTTP_404_NOT_FOUND)

        if invitation.is_expired:
            invitation.status = Invitation.Status.EXPIRED
            invitation.save(update_fields=["status"])
            return Response({"detail": "This invitation has expired."}, status=status.HTTP_410_GONE)

        if invitation.status != Invitation.Status.PENDING:
            return Response(
                {"detail": f"This invitation has already been {invitation.status}."},
                status=status.HTTP_410_GONE,
            )

        serializer = AcceptInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        # Check username uniqueness
        if User.objects.filter(username=data["username"]).exists():
            return Response(
                {"username": ["Username already taken."]},
                status=status.HTTP_409_CONFLICT,
            )

        # Invalidate any previous OTPs for this invitation
        InvitationOTP.objects.filter(invitation=invitation, consumed_at__isnull=True).update(
            consumed_at=timezone.now()
        )

        # Generate OTP and store pending registration data
        otp_code = generate_code()
        otp_record = InvitationOTP(
            invitation=invitation,
            pending_username=data["username"],
            pending_password_hash=make_password(data["password"]),
        )
        otp_record.set_code(otp_code)
        otp_record.save()

        # Send OTP email
        try:
            send_otp_email(invitation, otp_code)
        except Exception as exc:
            logger.error("Failed to send OTP email to %s: %s", invitation.email, exc)
            return Response(
                {"detail": "Failed to send verification email. Please try again."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        logger.info("OTP sent for invitation %s to %s", invitation.pk, invitation.email)

        # Mask the email for the frontend
        email = invitation.email
        parts = email.split("@")
        if len(parts[0]) > 2:
            masked = parts[0][0] + "***" + parts[0][-1] + "@" + parts[1]
        else:
            masked = parts[0][0] + "***@" + parts[1]

        return Response(
            {
                "step": "otp_required",
                "detail": "A verification code has been sent to your email.",
                "masked_email": masked,
            },
            status=status.HTTP_200_OK,
        )


class VerifyOTPView(APIView):
    """
    POST /api/invitations/accept/<token>/verify-otp/
    Step 2 of 2: Verify OTP code and create the user account.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, token):
        try:
            invitation = Invitation.objects.select_related("organization", "role").get(token=token)
        except Invitation.DoesNotExist:
            return Response({"detail": "Invalid invitation link."}, status=status.HTTP_404_NOT_FOUND)

        if invitation.status != Invitation.Status.PENDING:
            return Response(
                {"detail": f"This invitation has already been {invitation.status}."},
                status=status.HTTP_410_GONE,
            )

        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        submitted_code = serializer.validated_data["otp"]

        # Find the latest unconsumed OTP for this invitation
        otp_record = (
            InvitationOTP.objects.filter(invitation=invitation, consumed_at__isnull=True)
            .order_by("-created_at")
            .first()
        )

        if not otp_record:
            return Response(
                {"detail": "No pending verification. Please submit the form again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if otp_record.is_expired:
            return Response(
                {"detail": "Verification code has expired. Please request a new one."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if otp_record.attempts >= otp_record.max_attempts:
            return Response(
                {"detail": "Too many attempts. Please request a new code."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        # Increment attempts
        otp_record.attempts += 1
        otp_record.save(update_fields=["attempts"])

        if not otp_record.check_code(submitted_code):
            remaining = otp_record.max_attempts - otp_record.attempts
            return Response(
                {"detail": f"Invalid code. {remaining} attempt(s) remaining."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # OTP is valid — create the user account
        # Re-check username hasn't been taken in the meantime
        if User.objects.filter(username=otp_record.pending_username).exists():
            return Response(
                {"detail": "Username was taken while verifying. Please start over."},
                status=status.HTTP_409_CONFLICT,
            )

        # Check that invitation email is not already in use by another account
        from apps.accounts.models import normalize_email
        normalized_email = normalize_email(invitation.email)
        if User.objects.filter(email=normalized_email).exists():
            return Response(
                {"detail": "A user with this email already exists."},
                status=status.HTTP_409_CONFLICT,
            )

        # One Org Admin enforcement at acceptance time
        if invitation.role.name == "org_admin":
            existing_admin = UserRole.objects.filter(
                role__name="org_admin",
                user__organization=invitation.organization,
                user__is_active_member=True,
            ).exists()
            if existing_admin:
                return Response(
                    {"detail": "This organization already has an Organization Admin. The invitation can no longer be accepted."},
                    status=status.HTTP_409_CONFLICT,
                )

        with transaction.atomic():
            user = User(
                username=otp_record.pending_username,
                email=normalized_email,
                password=otp_record.pending_password_hash,
                organization=invitation.organization,
                role=invitation.role.name,
            )
            user.save()
            UserRole.objects.create(user=user, role=invitation.role)

            invitation.status = Invitation.Status.ACCEPTED
            invitation.accepted_at = timezone.now()
            invitation.accepted_by = user
            invitation.save(update_fields=["status", "accepted_at", "accepted_by"])

            otp_record.consumed_at = timezone.now()
            otp_record.save(update_fields=["consumed_at"])

        logger.info(
            "Invitation accepted (OTP verified): %s joined %s as %s",
            user.username,
            invitation.organization.name,
            invitation.role.display_name,
        )

        from services.audit import log_action
        from apps.roles_permissions.models import AuditLog
        log_action(
            action=AuditLog.Action.INVITATION_ACCEPTED,
            actor=user,
            target_type="Invitation",
            target_id=invitation.pk,
            target_label=invitation.organization.name,
            metadata={"role": invitation.role.name, "organization": invitation.organization.name},
        )

        return Response(
            {"detail": "Account created. You can now log in."},
            status=status.HTTP_201_CREATED,
        )


class ResendOTPView(APIView):
    """
    POST /api/invitations/accept/<token>/resend-otp/
    Resend a new OTP code for a pending invitation (with cooldown).
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, token):
        try:
            invitation = Invitation.objects.select_related("organization", "role").get(token=token)
        except Invitation.DoesNotExist:
            return Response({"detail": "Invalid invitation link."}, status=status.HTTP_404_NOT_FOUND)

        if invitation.status != Invitation.Status.PENDING:
            return Response(
                {"detail": f"This invitation has already been {invitation.status}."},
                status=status.HTTP_410_GONE,
            )

        # Find the latest OTP to check cooldown and copy pending data
        latest_otp = (
            InvitationOTP.objects.filter(invitation=invitation)
            .order_by("-created_at")
            .first()
        )

        if not latest_otp:
            return Response(
                {"detail": "No pending verification. Please submit the form first."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Enforce 60-second cooldown
        cooldown_seconds = 60
        elapsed = (timezone.now() - latest_otp.created_at).total_seconds()
        if elapsed < cooldown_seconds:
            wait = int(cooldown_seconds - elapsed)
            return Response(
                {"detail": f"Please wait {wait} seconds before requesting a new code."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        # Invalidate old OTPs
        InvitationOTP.objects.filter(invitation=invitation, consumed_at__isnull=True).update(
            consumed_at=timezone.now()
        )

        # Create fresh OTP with the same pending registration data
        otp_code = generate_code()
        otp_record = InvitationOTP(
            invitation=invitation,
            pending_username=latest_otp.pending_username,
            pending_password_hash=latest_otp.pending_password_hash,
        )
        otp_record.set_code(otp_code)
        otp_record.save()

        try:
            send_otp_email(invitation, otp_code)
        except Exception as exc:
            logger.error("Failed to resend OTP email to %s: %s", invitation.email, exc)
            return Response(
                {"detail": "Failed to send verification email."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            {"detail": "A new verification code has been sent to your email."},
            status=status.HTTP_200_OK,
        )
