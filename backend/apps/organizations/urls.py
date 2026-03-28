from django.urls import path
from . import views

app_name = "organizations"

urlpatterns = [
    path("me/", views.MyOrganizationView.as_view(), name="my-org"),
    path("me/update/", views.OrganizationUpdateView.as_view(), name="update-org"),
    path("contact/", views.OrganizationContactView.as_view(), name="org-contact"),
    # Verification
    path("verification/status/", views.VerificationStatusView.as_view(), name="verification-status"),
    path("verification/submit/", views.VerificationSubmitView.as_view(), name="verification-submit"),
]
