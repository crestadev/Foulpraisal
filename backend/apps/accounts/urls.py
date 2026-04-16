from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from . import views

app_name = "accounts"

urlpatterns = [
    path("register/", views.RegisterView.as_view(), name="register"),
    path("verify-email/", views.VerifyEmailView.as_view(), name="verify-email"),
    path("verify-email/resend/", views.ResendVerificationView.as_view(), name="verify-email-resend"),
    path("login/", views.EmailOrUsernameLoginView.as_view(), name="login"),
    path("refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("me/", views.MeView.as_view(), name="me"),
    path("me/profile-picture/", views.ProfilePictureView.as_view(), name="profile-picture"),
    path("change-password/", views.PasswordChangeView.as_view(), name="change-password"),
    # Email change verification
    path("email-change/", views.EmailChangeInitiateView.as_view(), name="email-change-initiate"),
    path("email-change/verify/", views.EmailChangeVerifyView.as_view(), name="email-change-verify"),
    path("email-change/resend/", views.EmailChangeResendView.as_view(), name="email-change-resend"),
    path("email-change/cancel/", views.EmailChangeCancelView.as_view(), name="email-change-cancel"),
    # Password reset (public)
    path("forgot-password/", views.ForgotPasswordView.as_view(), name="forgot-password"),
    path("reset-password/verify-code/", views.VerifyResetCodeView.as_view(), name="reset-password-verify-code"),
    path("reset-password/resend/", views.ResendResetCodeView.as_view(), name="reset-password-resend"),
    path("reset-password/confirm/", views.ResetPasswordConfirmView.as_view(), name="reset-password-confirm"),
    # Member management
    path("members/", views.MemberListView.as_view(), name="member-list"),
    path("members/<int:pk>/", views.MemberDetailView.as_view(), name="member-detail"),
    path("members/<int:pk>/role/", views.MemberUpdateRoleView.as_view(), name="member-update-role"),
    path("members/<int:pk>/deactivate/", views.MemberDeactivateView.as_view(), name="member-deactivate"),
    path("members/<int:pk>/activate/", views.MemberActivateView.as_view(), name="member-activate"),
    path("members/<int:pk>/remove/", views.MemberRemoveView.as_view(), name="member-remove"),
]
