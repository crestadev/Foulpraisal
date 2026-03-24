from django.urls import path
from . import views

app_name = "contact"

urlpatterns = [
    # Public/authenticated — contact info & submission
    path("info/", views.ContactInfoView.as_view(), name="info"),
    path("submit/", views.SubmitContactRequestView.as_view(), name="submit"),

    # Authenticated user — own requests
    path("my-requests/", views.MyContactRequestsView.as_view(), name="my-requests"),

    # Thread detail, reply & delete (authenticated)
    path("requests/<int:pk>/", views.ContactRequestDetailView.as_view(), name="request-detail"),
    path("requests/<int:pk>/reply/", views.ContactRequestReplyView.as_view(), name="request-reply"),
    path("requests/<int:pk>/delete/", views.ContactRequestDeleteView.as_view(), name="request-delete"),

    # Org admin — org-targeted requests
    path("org-requests/", views.OrgContactRequestsView.as_view(), name="org-requests"),
    path(
        "org-requests/<int:pk>/status/",
        views.OrgContactRequestStatusView.as_view(),
        name="org-request-status",
    ),

    # System owner — all support requests
    path("owner-requests/", views.OwnerContactRequestsView.as_view(), name="owner-requests"),
    path("owner-all/", views.OwnerAllContactRequestsView.as_view(), name="owner-all"),
    path(
        "owner-requests/<int:pk>/status/",
        views.OwnerContactRequestStatusView.as_view(),
        name="owner-request-status",
    ),
]
