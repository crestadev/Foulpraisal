from django.urls import path
from . import views
from . import payment_views

app_name = "subscriptions"

urlpatterns = [
    path("plans/", views.PlanListView.as_view(), name="plan-list"),
    path("me/", views.MySubscriptionView.as_view(), name="my-subscription"),
    path("upgrade/", views.UpgradeSubscriptionView.as_view(), name="upgrade"),
    path("cancel/", views.CancelSubscriptionView.as_view(), name="cancel"),
    path("auto-renew/", views.ToggleAutoRenewView.as_view(), name="auto-renew"),
    path("history/", views.SubscriptionHistoryView.as_view(), name="history"),
    # Khalti payment endpoints
    path("pay/initiate/", payment_views.InitiatePaymentView.as_view(), name="pay-initiate"),
    path("pay/verify/", payment_views.VerifyPaymentView.as_view(), name="pay-verify"),
    path("pay/history/", payment_views.PaymentHistoryView.as_view(), name="pay-history"),
    # Invoice endpoints
    path("invoices/", payment_views.InvoiceListView.as_view(), name="invoice-list"),
    path("invoices/<int:pk>/download/", payment_views.InvoiceDownloadView.as_view(), name="invoice-download"),
]
