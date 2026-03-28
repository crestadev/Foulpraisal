from django.urls import path
from . import views

app_name = "invitations"

urlpatterns = [
    path("", views.InvitationListView.as_view(), name="list"),
    path("create/", views.CreateInvitationView.as_view(), name="create"),
    path("<int:pk>/resend/", views.ResendInvitationView.as_view(), name="resend"),
    path("<int:pk>/revoke/", views.RevokeInvitationView.as_view(), name="revoke"),
    path("accept/<str:token>/", views.InvitationInfoView.as_view(), name="info"),
    path("accept/<str:token>/confirm/", views.AcceptInvitationView.as_view(), name="accept"),
    path("accept/<str:token>/verify-otp/", views.VerifyOTPView.as_view(), name="verify-otp"),
    path("accept/<str:token>/resend-otp/", views.ResendOTPView.as_view(), name="resend-otp"),
]
