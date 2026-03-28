"""
Subscription-related email notifications.
Uses the centralized send_mail_with_log() and build_branded_email() from services.email.
"""
import logging

from django.conf import settings

from services.email import build_branded_email, send_mail_with_log

logger = logging.getLogger(__name__)


def _resolve_recipient_email(organization):
    """Return org contact email, or fallback to org admin (owner) email."""
    if organization.contact_email:
        return organization.contact_email
    if organization.owner_user and organization.owner_user.email:
        return organization.owner_user.email
    return ""


def send_subscription_success_email(*, organization, subscription, payment, invoice):
    """
    Send a payment success + subscription activated email.

    If email fails, logs the error but does NOT raise — payment should not be
    rolled back because of an email failure.
    """
    recipient = _resolve_recipient_email(organization)
    if not recipient:
        logger.warning("No billing email for org=%s — skipping subscription email", organization.name)
        return

    amount_display = f"Rs. {payment.amount / 100:,.2f}"
    fmt = "%B %d, %Y"
    activation_date = subscription.updated_at.strftime(fmt) if subscription.updated_at else "N/A"
    expiry_date = subscription.expires_at.strftime(fmt) if subscription.expires_at else "N/A"
    invoice_number = invoice.invoice_number if invoice else "N/A"
    transaction_ref = payment.transaction_id or payment.pidx or "N/A"

    # Build download link
    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173")
    invoice_link = ""
    if invoice:
        invoice_link = f"{frontend_url}/subscription"

    body_html = f"""
    <div style="text-align:center;margin-bottom:24px;">
        <div style="display:inline-block;background:#ecfdf5;border-radius:50%;padding:16px;margin-bottom:12px;">
            <span style="font-size:32px;">&#10003;</span>
        </div>
        <h2 style="color:#1e293b;margin:0 0 4px;font-size:20px;">Payment Successful!</h2>
        <p style="color:#64748b;margin:0;font-size:14px;">Your Premium subscription has been activated.</p>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;width:40%;">Organization</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{organization.name}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Plan</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{subscription.plan.display_name}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Activation Date</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;">{activation_date}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Expiry Date</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;">{expiry_date}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Amount Paid</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{amount_display}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Payment Method</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;">Khalti</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Transaction Ref</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:12px;">{transaction_ref}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;">Invoice Number</td>
            <td style="padding:10px 0;color:#1e293b;font-weight:600;">{invoice_number}</td>
        </tr>
    </table>

    {"<div style='text-align:center;margin:24px 0 8px;'><a href='" + invoice_link + "' style='display:inline-block;background:#1e293b;color:#ffffff;padding:12px 28px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600;'>View Subscription &amp; Download Invoice</a></div>" if invoice_link else ""}

    <p style="color:#94a3b8;font-size:12px;text-align:center;margin-top:16px;">
        If you have any questions, please contact our support team.
    </p>
    """

    html_body = build_branded_email(
        subtitle="Premium Subscription Activated",
        body_html=body_html,
    )

    plain_body = (
        f"Payment Successful — Premium Subscription Activated\n\n"
        f"Organization: {organization.name}\n"
        f"Plan: {subscription.plan.display_name}\n"
        f"Activation Date: {activation_date}\n"
        f"Expiry Date: {expiry_date}\n"
        f"Amount Paid: {amount_display}\n"
        f"Payment Method: Khalti\n"
        f"Transaction Ref: {transaction_ref}\n"
        f"Invoice Number: {invoice_number}\n\n"
        f"Visit {invoice_link or 'your dashboard'} to view your subscription details.\n\n"
        f"Thank you for choosing Foulpraisal!"
    )

    try:
        send_mail_with_log(
            recipient=recipient,
            subject=f"Premium Subscription Activated — {organization.name}",
            plain_body=plain_body,
            html_body=html_body,
            email_type="subscription_success",
            related_object_type="invoice",
            related_object_id=invoice.pk if invoice else None,
            fail_silently=True,
        )
    except Exception as exc:
        # Should not reach here because fail_silently=True, but just in case
        logger.error("Failed to send subscription email for org=%s: %s", organization.name, exc)
