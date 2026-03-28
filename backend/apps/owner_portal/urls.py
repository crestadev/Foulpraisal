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
    path("users/<int:pk>/detail/", views.OwnerUserDetailView.as_view(), name="user-detail"),
    path("users/<int:pk>/<str:action>/", views.OwnerUserActionView.as_view(), name="user-action"),
    path("audit-logs/", views.OwnerAuditLogView.as_view(), name="audit-logs"),
    path("audit-logs/filters/", views.OwnerAuditLogFiltersView.as_view(), name="audit-log-filters"),
    path("email-logs/", views.OwnerEmailLogView.as_view(), name="email-logs"),
    # Billing / Invoices
    path("billing/", views.OwnerBillingOverviewView.as_view(), name="billing-overview"),
    path("invoices/", views.OwnerInvoiceListView.as_view(), name="invoice-list"),
    path("invoices/<int:pk>/download/", views.OwnerInvoiceDownloadView.as_view(), name="invoice-download"),
    # Verification queue
    path("verifications/", views.OwnerVerificationQueueView.as_view(), name="verification-list"),
    path("verifications/<int:pk>/", views.OwnerVerificationDetailView.as_view(), name="verification-detail"),
    path("verifications/<int:pk>/<str:action>/", views.OwnerVerificationActionView.as_view(), name="verification-action"),
]
