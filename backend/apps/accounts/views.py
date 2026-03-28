from django.contrib.auth import get_user_model
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.decorators import permission_required
from apps.roles_permissions.models import Role, UserRole
from .models import field_visible_to
from .serializers import (
    EmailChangeInitiateSerializer,
    EmailChangeVerifySerializer,
    ForgotPasswordSerializer,
    PasswordChangeSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    ResendResetCodeSerializer,
    ResetPasswordSerializer,
    UserSerializer,
    VerifyResetCodeSerializer,
)
from .token_serializers import EmailOrUsernameTokenSerializer

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    """Register a new user account (creates org + assigns org_admin + free plan)."""

    serializer_class = RegisterSerializer
    authentication_classes = []
    permission_classes = (permissions.AllowAny,)


class EmailOrUsernameLoginView(APIView):
    """POST /api/auth/login/ — authenticate with email or username."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = EmailOrUsernameTokenSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data)


class MeView(APIView):
    """Return or update the currently authenticated user."""

    def get(self, request):
        serializer = UserSerializer(request.user, context={"request": request})
        return Response(serializer.data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            request.user, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user, context={"request": request}).data)


class ProfilePictureView(APIView):
    """POST /api/auth/me/profile-picture/ — upload or remove profile picture."""

    ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
    MAX_SIZE = 2 * 1024 * 1024  # 2 MB

    def post(self, request):
        user = request.user
        if user.is_system_owner:
            return Response(
                {"detail": "Profile pictures are not available for system owners."},
                status=status.HTTP_403_FORBIDDEN,
            )
        pic = request.FILES.get("profile_picture")
        if not pic:
            return Response({"detail": "No file provided."}, status=status.HTTP_400_BAD_REQUEST)
        if pic.content_type not in self.ALLOWED_TYPES:
            return Response(
                {"detail": "Only JPG, PNG, and WebP images are allowed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if pic.size > self.MAX_SIZE:
            return Response(
                {"detail": "Image must be smaller than 2 MB."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.profile_picture = pic
        user.save(update_fields=["profile_picture"])
        return Response(UserSerializer(user, context={"request": request}).data)

    def delete(self, request):
        user = request.user
        if user.is_system_owner:
            return Response(
                {"detail": "Profile pictures are not available for system owners."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if user.profile_picture:
            user.profile_picture.delete(save=False)
            user.profile_picture = None
            user.save(update_fields=["profile_picture"])
        return Response(UserSerializer(user, context={"request": request}).data)


class PasswordChangeView(APIView):
    """POST /api/auth/change-password/ — change authenticated user's password."""

    def post(self, request):
        serializer = PasswordChangeSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])

        # Send security notification (fail_silently — don't block the response)
        from .password_reset_service import _send_password_changed_email
        _send_password_changed_email(request.user)

        return Response({"detail": "Password changed successfully."})


class MemberListView(APIView):
    """GET /api/auth/members/ — list members in the current org."""

    @permission_required("members.view")
    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        members = User.objects.filter(organization=org, is_system_owner=False).select_related("user_role__role")

        viewer_is_org_admin = False
        try:
            viewer_is_org_admin = request.user.user_role.role.name == "org_admin"
        except Exception:
            pass
        viewer_is_system_owner = request.user.is_system_owner

        data = []
        for m in members:
            role_name = ""
            role_display = ""
            try:
                role_name = m.user_role.role.name
                role_display = m.user_role.role.display_name
            except Exception:
                role_name = m.role
                role_display = m.get_role_display()

            vis_kwargs = dict(viewer_is_org_admin=viewer_is_org_admin, viewer_is_system_owner=viewer_is_system_owner)
            name_visible = field_visible_to(m.name_visibility, **vis_kwargs)
            data.append({
                "id": m.id,
                "username": m.username,
                "email": m.email,
                "first_name": m.first_name if name_visible else "",
                "last_name": m.last_name if name_visible else "",
                "phone": m.phone if field_visible_to(m.phone_visibility, **vis_kwargs) else "",
                "role_name": role_name,
                "role_display_name": role_display,
                "is_active_member": m.is_active_member,
                "date_joined": m.date_joined,
                "profile_picture_url": request.build_absolute_uri(m.profile_picture.url) if m.profile_picture else None,
            })
        return Response(data)


class MemberDetailView(APIView):
    """GET /api/auth/members/<pk>/ — single member detail with visibility enforcement."""

    @permission_required("members.view")
    def get(self, request, pk):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        try:
            m = User.objects.select_related("user_role__role").get(
                pk=pk, organization=org, is_system_owner=False,
            )
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=status.HTTP_404_NOT_FOUND)

        # If viewing yourself, show everything
        is_self = request.user.pk == m.pk
        viewer_is_org_admin = False
        try:
            viewer_is_org_admin = request.user.user_role.role.name == "org_admin"
        except Exception:
            pass
        viewer_is_system_owner = request.user.is_system_owner

        vis_kwargs = dict(viewer_is_org_admin=viewer_is_org_admin, viewer_is_system_owner=viewer_is_system_owner)
        name_allowed = is_self or field_visible_to(m.name_visibility, **vis_kwargs)
        phone_allowed = is_self or field_visible_to(m.phone_visibility, **vis_kwargs)

        role_name = role_display = ""
        try:
            role_name = m.user_role.role.name
            role_display = m.user_role.role.display_name
        except Exception:
            role_name = m.role
            role_display = m.get_role_display()

        return Response({
            "id": m.id,
            "username": m.username,
            "email": m.email,
            "first_name": m.first_name if name_allowed else None,
            "last_name": m.last_name if name_allowed else None,
            "phone": m.phone if phone_allowed else None,
            "role_name": role_name,
            "role_display_name": role_display,
            "is_active_member": m.is_active_member,
            "date_joined": m.date_joined,
            "name_hidden": not name_allowed,
            "phone_hidden": not phone_allowed,
            "profile_picture_url": request.build_absolute_uri(m.profile_picture.url) if m.profile_picture else None,
        })


class MemberUpdateRoleView(APIView):
    """PATCH /api/auth/members/<pk>/role/ — change a member's role."""

    @permission_required("members.update_role")
    def patch(self, request, pk):
        org = request.user.organization
        try:
            member = User.objects.get(pk=pk, organization=org, is_system_owner=False)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=status.HTTP_404_NOT_FOUND)

        role_id = request.data.get("role_id")
        if not role_id:
            return Response({"detail": "role_id required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            role = Role.objects.get(pk=role_id, is_system_role=False)
        except Role.DoesNotExist:
            return Response({"detail": "Invalid role."}, status=status.HTTP_400_BAD_REQUEST)

        # ── One Org Admin enforcement ────────────────────────────
        current_role_name = None
        try:
            current_role_name = member.user_role.role.name
        except Exception:
            pass

        if role.name == "org_admin" and current_role_name != "org_admin":
            # Trying to promote to org_admin — check if one already exists
            existing = UserRole.objects.filter(
                role__name="org_admin",
                user__organization=org,
                user__is_active_member=True,
            ).exists()
            if existing:
                return Response(
                    {"detail": "This organization already has an Organization Admin. Only one is allowed."},
                    status=status.HTTP_409_CONFLICT,
                )

        if current_role_name == "org_admin" and role.name != "org_admin":
            # Trying to demote the org_admin — block it
            return Response(
                {"detail": "Cannot change the role of the only Organization Admin. Transfer admin rights first."},
                status=status.HTTP_409_CONFLICT,
            )

        user_role, created = UserRole.objects.get_or_create(user=member, defaults={"role": role})
        if not created:
            user_role.role = role
            user_role.save(update_fields=["role"])

        return Response({"detail": f"Role updated to {role.display_name}."})


class MemberDeactivateView(APIView):
    """POST /api/auth/members/<pk>/deactivate/ — deactivate a member."""

    @permission_required("members.update_role")
    def post(self, request, pk):
        org = request.user.organization
        try:
            member = User.objects.get(pk=pk, organization=org, is_system_owner=False)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=status.HTTP_404_NOT_FOUND)

        if member.pk == request.user.pk:
            return Response({"detail": "Cannot deactivate yourself."}, status=status.HTTP_400_BAD_REQUEST)

        # Prevent deactivating the org admin
        try:
            if member.user_role.role.name == "org_admin":
                return Response(
                    {"detail": "Cannot deactivate the Organization Admin. Transfer admin rights first."},
                    status=status.HTTP_409_CONFLICT,
                )
        except Exception:
            pass

        member.is_active_member = False
        member.is_active = False
        member.save(update_fields=["is_active_member", "is_active"])

        from apps.owner_portal.models import AuditLog
        AuditLog.objects.create(
            actor=request.user,
            action=f"Deactivated member '{member.username}'",
            target_type="user",
            target_id=member.pk,
            details={"organization": org.name if org else None},
        )
        return Response({"detail": "Member deactivated."})


class MemberActivateView(APIView):
    """POST /api/auth/members/<pk>/activate/ — reactivate a member."""

    @permission_required("members.update_role")
    def post(self, request, pk):
        org = request.user.organization
        try:
            member = User.objects.get(pk=pk, organization=org, is_system_owner=False)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=status.HTTP_404_NOT_FOUND)

        member.is_active_member = True
        member.is_active = True
        member.save(update_fields=["is_active_member", "is_active"])

        from apps.owner_portal.models import AuditLog
        AuditLog.objects.create(
            actor=request.user,
            action=f"Reactivated member '{member.username}'",
            target_type="user",
            target_id=member.pk,
            details={"organization": org.name if org else None},
        )
        return Response({"detail": "Member activated."})


class MemberRemoveView(APIView):
    """DELETE /api/auth/members/<pk>/ — permanently remove a member."""

    @permission_required("members.update_role")
    def delete(self, request, pk):
        org = request.user.organization
        try:
            member = User.objects.get(pk=pk, organization=org, is_system_owner=False)
        except User.DoesNotExist:
            return Response({"detail": "Member not found."}, status=status.HTTP_404_NOT_FOUND)

        if member.pk == request.user.pk:
            return Response({"detail": "Cannot remove yourself."}, status=status.HTTP_400_BAD_REQUEST)

        from services.deletion import delete_user
        username = member.username
        member_pk = member.pk
        try:
            delete_user(member, actor=request.user)
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_409_CONFLICT)

        from apps.owner_portal.models import AuditLog
        AuditLog.objects.create(
            actor=request.user,
            action=f"Permanently removed member '{username}'",
            target_type="user",
            target_id=member_pk,
            details={"organization": org.name if org else None},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class EmailChangeInitiateView(APIView):
    """POST /api/auth/email-change/ — request email change (sends verification code)."""

    def post(self, request):
        serializer = EmailChangeInitiateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        from .email_change_service import initiate_email_change
        try:
            initiate_email_change(request.user, serializer.validated_data["new_email"])
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            return Response(
                {"detail": "Failed to send verification email. Please try again later."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return Response({"detail": "Verification code sent to your new email address."})


class EmailChangeVerifyView(APIView):
    """POST /api/auth/email-change/verify/ — verify code and finalize email change."""

    def post(self, request):
        serializer = EmailChangeVerifySerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        from .email_change_service import verify_email_change
        try:
            verify_email_change(request.user, serializer.validated_data["code"])
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            UserSerializer(request.user, context={"request": request}).data,
        )


class EmailChangeResendView(APIView):
    """POST /api/auth/email-change/resend/ — resend verification code."""

    def post(self, request):
        from .email_change_service import resend_email_change_code
        try:
            resend_email_change_code(request.user)
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            return Response(
                {"detail": "Failed to send verification email. Please try again later."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return Response({"detail": "New verification code sent."})


class EmailChangeCancelView(APIView):
    """DELETE /api/auth/email-change/ — cancel pending email change."""

    def delete(self, request):
        from .email_change_service import cancel_email_change
        try:
            cancel_email_change(request.user)
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"detail": "Email change request cancelled."})


class ForgotPasswordView(APIView):
    """POST /api/auth/forgot-password/ — send a verification code to email."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .password_reset_service import request_password_reset
        try:
            request_password_reset(serializer.validated_data["email"])
        except Exception:
            pass  # Never reveal whether the email exists or if sending failed

        return Response(
            {"detail": "If an account with that email exists, a verification code has been sent."},
        )


class VerifyResetCodeView(APIView):
    """POST /api/auth/reset-password/verify-code/ — verify the 6-digit code."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = VerifyResetCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .password_reset_service import verify_reset_code
        try:
            reset_token = verify_reset_code(
                serializer.validated_data["email"],
                serializer.validated_data["code"],
            )
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"reset_token": reset_token})


class ResendResetCodeView(APIView):
    """POST /api/auth/reset-password/resend/ — resend the verification code."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = ResendResetCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .password_reset_service import resend_reset_code
        try:
            resend_reset_code(serializer.validated_data["email"])
        except Exception:
            pass  # Never reveal whether the email exists or if sending failed

        return Response(
            {"detail": "If an account with that email exists, a new verification code has been sent."},
        )


class ResetPasswordConfirmView(APIView):
    """POST /api/auth/reset-password/confirm/ — set new password (requires verified reset token)."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .password_reset_service import confirm_password_reset
        try:
            confirm_password_reset(
                serializer.validated_data["reset_token"],
                serializer.validated_data["new_password"],
            )
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"detail": "Password reset successful. You can now sign in with your new password."})
