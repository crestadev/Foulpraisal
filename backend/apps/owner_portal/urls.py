from django.urls import path
from . import views

app_name = "owner_portal"

urlpatterns = [
    path("dashboard/", views.OwnerDashboardView.as_view(), name="dashboard"),
    path("analytics/", views.OwnerAnalyticsView.as_view(), name="analytics"),
    path("organizations/", views.OwnerOrganizationListView.as_view(), name="org-list"),
    path("organizations/<int:pk>/", views.OwnerOrganizationDetailView.as_view(), name="org-detail"),
    path("organizations/<int:pk>/transfer-ownership/", views.OwnerTransferOwnershipView.as_view(), name="org-transfer"),
    path("organizations/<int:pk>/<str:action>/", views.OwnerOrganizationActionView.as_view(), name="org-action"),
    path("subscriptions/", views.OwnerSubscriptionListView.as_view(), name="sub-list"),
    path("subscriptions/<int:pk>/manage/", views.OwnerSubscriptionManageView.as_view(), name="sub-manage"),
    path("users/", views.OwnerUserListView.as_view(), name="user-list"),
    path("users/<int:pk>/<str:action>/", views.OwnerUserActionView.as_view(), name="user-action"),
    path("audit-logs/", views.OwnerAuditLogView.as_view(), name="audit-logs"),
    path("email-logs/", views.OwnerEmailLogView.as_view(), name="email-logs"),
]
