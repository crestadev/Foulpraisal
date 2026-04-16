from django.contrib.auth import get_user_model
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.decorators import permission_required
from apps.roles_permissions.models import Role, UserRole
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

    def perform_create(self, serializer):
        self._user = serializer.save()

    def create(self, request, *args, **kwargs):
        from .email_verification_service import create_verification

        response = super().create(request, *args, **kwargs)
        create_verification(self._user)
        response.data = {
            "detail": "Account created. A verification code has been sent to your email.",
            "email": self._user.email,
        }
        response.status_code = status.HTTP_201_CREATED
        return response


class VerifyEmailView(APIView):
    """POST /api/auth/verify-email/ — verify registration email with OTP code."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        email = request.data.get("email", "").strip().lower()
        code = request.data.get("code", "").strip()
        if not email or not code:
            return Response(
                {"detail": "Email and code are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            return Response(
                {"detail": "No account found with this email."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if user.email_verified:
            return Response({"detail": "Email is already verified."})

        from .email_verification_service import verify_email
        try:
            verify_email(user, code)
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

        # Issue JWT tokens now that email is verified
        from rest_framework_simplejwt.tokens import RefreshToken
        refresh = RefreshToken.for_user(user)
        return Response({
            "detail": "Email verified successfully.",
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        })


class ResendVerificationView(APIView):
    """POST /api/auth/verify-email/resend/ — resend the verification code."""

    authentication_classes = []
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        email = request.data.get("email", "").strip().lower()
        if not email:
            return Response(
                {"detail": "Email is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            # Don't reveal whether email exists
            return Response({"detail": "If the email is registered, a new code has been sent."})

        if user.email_verified:
            return Response({"detail": "Email is already verified."})

        from .email_verification_service import resend_verification
        try:
            resend_verification(user)
        except Exception:
            return Response(
                {"detail": "Failed to send verification email. Please try again later."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return Response({"detail": "If the email is registered, a new code has been sent."})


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

            data.append({
                "id": m.id,
                "username": m.username,
                "email": m.email,
                "first_name": m.first_name,
                "last_name": m.last_name,
                "phone": m.phone,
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
            "first_name": m.first_name,
            "last_name": m.last_name,
            "phone": m.phone,
            "role_name": role_name,
            "role_display_name": role_display,
            "is_active_member": m.is_active_member,
            "date_joined": m.date_joined,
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

        member.role = role.name
        member.save(update_fields=["role"])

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

        from services.audit import log_action
        from apps.roles_permissions.models import AuditLog
        log_action(
            action=AuditLog.Action.MEMBER_DEACTIVATE,
            actor=request.user,
            target_type="User",
            target_id=member.pk,
            target_label=member.username,
            metadata={"organization": org.name if org else None},
            request=request,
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

        from services.audit import log_action
        from apps.roles_permissions.models import AuditLog
        log_action(
            action=AuditLog.Action.MEMBER_ACTIVATE,
            actor=request.user,
            target_type="User",
            target_id=member.pk,
            target_label=member.username,
            metadata={"organization": org.name if org else None},
            request=request,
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

        from services.audit import log_action
        from apps.roles_permissions.models import AuditLog
        log_action(
            action=AuditLog.Action.MEMBER_REMOVE,
            actor=request.user,
            target_type="User",
            target_id=member_pk,
            target_label=username,
            metadata={"organization": org.name if org else None},
            request=request,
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
