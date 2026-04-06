"""
Payment views — Khalti initiate and verify endpoints.
"""
import uuid
import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.decorators import permission_required
from apps.roles_permissions.models import AuditLog
from services.audit import log_action
from .models import Plan, OrganizationSubscription, PaymentRecord, SubscriptionHistory
from .serializers import OrganizationSubscriptionSerializer, PaymentRecordSerializer
from .services.khalti_service import initiate_payment, lookup_payment
from .services.invoice_service import create_invoice_for_payment
from .services.notification_service import send_subscription_success_email

logger = logging.getLogger(__name__)

PREMIUM_DURATION_DAYS = 365
TESTING_MODE = False  # Set to True for 1-minute testing durations
TESTING_DURATION = timedelta(minutes=1)


class InitiatePaymentView(APIView):
    """POST /api/subscriptions/pay/initiate/ — start Khalti checkout for Premium upgrade."""

    @permission_required("subscription.manage")
    def post(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        premium_plan = Plan.objects.filter(name="premium", is_active=True).first()
        if not premium_plan:
            return Response({"detail": "Premium plan not available."}, status=status.HTTP_404_NOT_FOUND)

        # Amount in paisa (NPR price * 100)
        amount_paisa = int(premium_plan.price * 100)
        if amount_paisa <= 0:
            return Response({"detail": "Premium plan has no valid price."}, status=status.HTTP_400_BAD_REQUEST)

        purchase_order_id = f"FP-{org.pk}-{uuid.uuid4().hex[:8]}"
        purchase_order_name = f"{org.name} — Premium Yearly Subscription"

        customer_info = {
            "name": request.user.get_full_name() or request.user.username,
            "email": request.user.email,
            "phone": getattr(request.user, "phone", "") or "",
        }

        result = initiate_payment(
            amount_paisa=amount_paisa,
            purchase_order_id=purchase_order_id,
            purchase_order_name=purchase_order_name,
            customer_info=customer_info,
        )

        if not result["success"]:
            return Response(
                {"detail": result.get("error", "Payment initiation failed.")},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        # Persist pending payment record
        payment = PaymentRecord.objects.create(
            organization=org,
            gateway="khalti",
            purchase_order_id=purchase_order_id,
            purchase_order_name=purchase_order_name,
            pidx=result["pidx"],
            amount=amount_paisa,
            status=PaymentRecord.Status.INITIATED,
            raw_initiate_response=result["raw_response"],
            created_by=request.user,
        )

        log_action(
            action=AuditLog.Action.PAYMENT_INITIATED,
            actor=request.user,
            target_type="Payment",
            target_id=payment.pk,
            target_label=org.name,
            metadata={"pidx": result["pidx"]},
            request=request,
        )

        return Response({
            "payment_url": result["payment_url"],
            "pidx": result["pidx"],
            "purchase_order_id": purchase_order_id,
        })


class VerifyPaymentView(APIView):
    """POST /api/subscriptions/pay/verify/ — verify Khalti payment and activate Premium."""

    @permission_required("subscription.manage")
    def post(self, request):
        pidx = request.data.get("pidx", "").strip()
        if not pidx:
            return Response({"detail": "pidx is required."}, status=status.HTTP_400_BAD_REQUEST)

        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        try:
            payment = PaymentRecord.objects.get(pidx=pidx, organization=org)
        except PaymentRecord.DoesNotExist:
            return Response({"detail": "Payment record not found."}, status=status.HTTP_404_NOT_FOUND)

        # Fast-path: already fully processed — no DB lock needed
        if payment.status == PaymentRecord.Status.COMPLETED and payment.applied_to_subscription:
            sub = OrganizationSubscription.objects.filter(organization=org).first()
            return Response({
                "payment_status": "Completed",
                "subscription": OrganizationSubscriptionSerializer(sub).data if sub else None,
                "message": "Payment already verified and subscription activated.",
            })

        # Call Khalti lookup (outside the DB transaction to avoid holding locks during HTTP call)
        result = lookup_payment(pidx)
        if not result["success"]:
            return Response(
                {"detail": result.get("error", "Payment lookup failed.")},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        khalti_status = result["status"]

        with transaction.atomic():
            # Re-fetch with row-level lock to prevent concurrent processing
            payment = PaymentRecord.objects.select_for_update().get(pk=payment.pk)

            # Double-check: another request may have completed while we were calling Khalti
            if payment.applied_to_subscription:
                sub = OrganizationSubscription.objects.filter(organization=org).first()
                return Response({
                    "payment_status": "Completed",
                    "subscription": OrganizationSubscriptionSerializer(sub).data if sub else None,
                    "message": "Payment already verified and subscription activated.",
                })

            payment.transaction_id = result.get("transaction_id", "")
            payment.raw_lookup_response = result["raw_response"]

            # Map Khalti status to our PaymentRecord status
            status_map = {
                "Completed": PaymentRecord.Status.COMPLETED,
                "Pending": PaymentRecord.Status.PENDING,
                "Initiated": PaymentRecord.Status.INITIATED,
                "Refunded": PaymentRecord.Status.REFUNDED,
                "Expired": PaymentRecord.Status.EXPIRED,
                "User canceled": PaymentRecord.Status.CANCELED,
            }
            payment.status = status_map.get(khalti_status, PaymentRecord.Status.FAILED)
            payment.save()

            # Only activate on Completed
            if khalti_status != "Completed":
                log_action(
                    action=AuditLog.Action.PAYMENT_VERIFIED,
                    actor=request.user,
                    target_type="Payment",
                    target_id=payment.pk,
                    target_label=org.name,
                    metadata={"khalti_status": khalti_status, "pidx": pidx},
                    request=request,
                )
                return Response({
                    "payment_status": khalti_status,
                    "subscription": None,
                    "message": f"Payment {khalti_status.lower()}. Subscription not activated.",
                })

            premium_plan = Plan.objects.filter(name="premium", is_active=True).first()
            if not premium_plan:
                return Response({"detail": "Premium plan unavailable."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            now = timezone.now()
            sub, created = OrganizationSubscription.objects.get_or_create(
                organization=org,
                defaults={"plan": premium_plan, "status": OrganizationSubscription.Status.ACTIVE},
            )

            old_plan_name = sub.plan.display_name if not created else "None"
            was_pending_renewal = (
                not created
                and sub.status == OrganizationSubscription.Status.PENDING_RENEWAL
            )

            # Extension rule:
            # If current premium still active and not expired → extend from current expires_at
            # If pending renewal (grace period) → start fresh from now
            # Otherwise → start from now
            if (
                not created
                and sub.plan.name == "premium"
                and sub.status == OrganizationSubscription.Status.ACTIVE
                and sub.expires_at
                and sub.expires_at > now
            ):
                sub.expires_at = sub.expires_at + (TESTING_DURATION if TESTING_MODE else timedelta(days=PREMIUM_DURATION_DAYS))
            else:
                sub.expires_at = now + (TESTING_DURATION if TESTING_MODE else timedelta(days=PREMIUM_DURATION_DAYS))

            sub.plan = premium_plan
            sub.status = OrganizationSubscription.Status.ACTIVE
            sub.renewal_grace_until = None  # Clear any grace period
            sub.save()

            # Mark payment as applied — prevents double-processing on retries
            payment.subscription = sub
            payment.applied_to_subscription = True
            payment.save(update_fields=["subscription", "applied_to_subscription", "updated_at"])

        action_label = "renewed_via_payment" if was_pending_renewal else "payment_activated"
        SubscriptionHistory.objects.create(
            organization=org,
            plan=premium_plan,
            action=action_label,
            changed_by=request.user,
            notes=f"Premium {'renewed' if was_pending_renewal else 'activated'} via Khalti payment (pidx: {pidx}). "
                  f"Expires: {sub.expires_at.strftime('%Y-%m-%d')}",
        )

        log_action(
            action=AuditLog.Action.SUBSCRIPTION_ACTIVATED,
            actor=request.user,
            target_type="Subscription",
            target_id=sub.pk,
            target_label=org.name,
            old_state={"plan": old_plan_name},
            new_state={"plan": "Premium", "expires": sub.expires_at.strftime("%Y-%m-%d")},
            metadata={"pidx": pidx, "txn": payment.transaction_id},
            request=request,
        )

        logger.info("Premium activated for org=%s pidx=%s expires=%s", org.name, pidx, sub.expires_at)

        # ── Generate invoice and send email (non-blocking for payment) ──
        invoice = None
        try:
            invoice = create_invoice_for_payment(
                payment=payment,
                subscription=sub,
                organization=org,
            )
        except Exception as exc:
            logger.error("Invoice generation failed for org=%s pidx=%s: %s", org.name, pidx, exc)

        try:
            send_subscription_success_email(
                organization=org,
                subscription=sub,
                payment=payment,
                invoice=invoice,
            )
        except Exception as exc:
            logger.error("Subscription email failed for org=%s pidx=%s: %s", org.name, pidx, exc)

        resp_data = {
            "payment_status": "Completed",
            "subscription": OrganizationSubscriptionSerializer(sub).data,
            "message": "Payment verified. Premium subscription activated!",
        }
        if invoice:
            resp_data["invoice_number"] = invoice.invoice_number
            resp_data["invoice_id"] = invoice.pk

        return Response(resp_data)


class PaymentHistoryView(APIView):
    """GET /api/subscriptions/pay/history/ — payment records for the current org."""

    @permission_required("subscription.view")
    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        payments = PaymentRecord.objects.filter(organization=org).order_by('-created_at')
        from apps.owner_portal.pagination import paginate_queryset
        return paginate_queryset(request, payments, lambda qs: PaymentRecordSerializer(qs, many=True).data)


class InvoiceListView(APIView):
    """GET /api/subscriptions/invoices/ — list invoices for the current org."""

    @permission_required("subscription.view")
    def get(self, request):
        from .models import Invoice
        from .serializers import InvoiceSerializer
        from apps.owner_portal.pagination import paginate_queryset

        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        invoices = Invoice.objects.filter(organization=org).order_by('-issued_at')
        return paginate_queryset(request, invoices, lambda qs: InvoiceSerializer(qs, many=True).data)


class InvoiceDownloadView(APIView):
    """GET /api/subscriptions/invoices/<pk>/download/ — download invoice PDF."""

    @permission_required("subscription.view")
    def get(self, request, pk):
        from django.http import FileResponse
        from .models import Invoice

        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        try:
            invoice = Invoice.objects.get(pk=pk, organization=org)
        except Invoice.DoesNotExist:
            return Response({"detail": "Invoice not found."}, status=status.HTTP_404_NOT_FOUND)

        if not invoice.pdf_file or not invoice.pdf_file.name:
            # Try to regenerate
            try:
                from .services.invoice_service import generate_invoice_pdf
                generate_invoice_pdf(invoice)
                invoice.refresh_from_db()
            except Exception:
                return Response({"detail": "Invoice PDF not available."}, status=status.HTTP_404_NOT_FOUND)

        try:
            return FileResponse(
                invoice.pdf_file.open("rb"),
                content_type="application/pdf",
                as_attachment=True,
                filename=f"{invoice.invoice_number}.pdf",
            )
        except FileNotFoundError:
            return Response({"detail": "Invoice PDF file missing."}, status=status.HTTP_404_NOT_FOUND)
