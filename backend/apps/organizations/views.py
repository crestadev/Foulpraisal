from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView

from services.audit import log_action
from apps.roles_permissions.models import AuditLog
from apps.roles_permissions.permissions import IsOrgMember, OrgAccessActive
from apps.roles_permissions.decorators import permission_required
from apps.roles_permissions.utils import user_has_permission
from .models import Organization, OrganizationVerificationRequest
from .serializers import (
    OrganizationSerializer,
    VerificationSubmitSerializer,
    VerificationRequestSerializer,
)


class MyOrganizationView(APIView):
    """GET /api/organizations/me/ — current user's organization details."""
    permission_classes = [IsOrgMember]

    def get(self, request):
        org = request.user.organization
        if not org:
            return Response(
                {"detail": "You are not part of any organization."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(OrganizationSerializer(org).data)


class OrganizationUpdateView(APIView):
    """PATCH /api/organizations/me/ — org admin updates org details."""
    permission_classes = [OrgAccessActive]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @permission_required("settings.manage")
    def patch(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        # Handle explicit logo removal
        data = request.data.copy()
        if "logo" in data and data["logo"] in ("", "null", None):
            org.logo.delete(save=False)
            data.pop("logo")
        serializer = OrganizationSerializer(org, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class OrganizationContactView(APIView):
    """GET /api/organizations/contact/ — org contact info for authenticated members."""
    permission_classes = [IsOrgMember]

    def get(self, request):
        org = request.user.organization
        if not org:
            return Response(
                {"detail": "You are not part of any organization."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response({
            "organization_name": org.name,
            "contact_email": org.contact_email,
            "contact_phone": org.contact_phone,
            "contact_address": org.contact_address,
        })


# ─── Organization Verification ──────────────────────────────────


class VerificationStatusView(APIView):
    """GET /api/organizations/verification/status/ — current verification state."""
    permission_classes = [IsOrgMember]

    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        latest_request = (
            OrganizationVerificationRequest.objects
            .filter(organization=org)
            .order_by("-created_at")
            .first()
        )

        return Response({
            "verification_status": org.verification_status,
            "access_status": org.access_status,
            "rejection_reason": org.rejection_reason,
            "verified_at": org.verified_at,
            "latest_request": VerificationRequestSerializer(
                latest_request, context={"request": request}
            ).data if latest_request else None,
        })


class VerificationSubmitView(APIView):
    """POST /api/organizations/verification/submit/ — org admin submits verification."""
    permission_classes = [IsOrgMember]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        # Prefer RBAC permission checks, but allow the organization owner as a safe fallback
        # for environments where UserRole links were lost after data resets.
        is_org_owner = bool(org.owner_user_id and org.owner_user_id == request.user.id)
        if not user_has_permission(request.user, "settings.manage") and not is_org_owner:
            return Response(
                {"detail": "Permission denied: settings.manage"},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Only allow submission from draft or rejected state
        if org.verification_status not in (
            Organization.VerificationStatus.DRAFT,
            Organization.VerificationStatus.REJECTED,
        ):
            return Response(
                {"detail": "Verification has already been submitted or approved."},
                status=status.HTTP_409_CONFLICT,
            )

        serializer = VerificationSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        vr = serializer.save(
            organization=org,
            submitted_by=request.user,
            status=OrganizationVerificationRequest.Status.PENDING,
        )

        org.verification_status = Organization.VerificationStatus.PENDING_VERIFICATION
        org.submitted_for_verification_at = timezone.now()
        org.rejection_reason = ""
        org.save(update_fields=[
            "verification_status", "submitted_for_verification_at",
            "rejection_reason", "updated_at",
        ])

        log_action(
            action=AuditLog.Action.ORG_VERIFY_SUBMIT,
            actor=request.user,
            target_type="Organization",
            target_id=org.pk,
            target_label=org.name,
            request=request,
        )

        return Response(
            VerificationRequestSerializer(vr, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
