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

    <p style="color:#64748b;font-size:13px;text-align:center;margin-top:12px;">
        {"Your invoice is also attached to this email as a PDF." if invoice else ""}
    </p>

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
        f"{'Your invoice PDF is attached to this email.' if invoice else ''}\n\n"
        f"Visit {invoice_link or 'your dashboard'} to view your subscription details.\n\n"
        f"Thank you for choosing Foulpraisal!"
    )

    try:
        # Attach invoice PDF if available
        attachments = []
        if invoice and invoice.pdf_file:
            try:
                invoice.pdf_file.open("rb")
                pdf_bytes = invoice.pdf_file.read()
                invoice.pdf_file.close()
                attachments.append(
                    (f"{invoice.invoice_number}.pdf", pdf_bytes, "application/pdf")
                )
            except Exception as pdf_exc:
                logger.warning("Could not read invoice PDF for attachment: %s", pdf_exc)

        send_mail_with_log(
            recipient=recipient,
            subject=f"Premium Subscription Activated — {organization.name}",
            plain_body=plain_body,
            html_body=html_body,
            email_type="subscription_success",
            related_object_type="invoice",
            related_object_id=invoice.pk if invoice else None,
            fail_silently=True,
            attachments=attachments or None,
        )
    except Exception as exc:
        # Should not reach here because fail_silently=True, but just in case
        logger.error("Failed to send subscription email for org=%s: %s", organization.name, exc)


def send_renewal_payment_link_email(*, organization, subscription):
    """
    Send a Khalti payment link email when subscription enters the renewal grace period.
    Org admin has RENEWAL_GRACE_DAYS to pay via Khalti before being downgraded.
    """
    recipient = _resolve_recipient_email(organization)
    if not recipient:
        logger.warning("No billing email for org=%s — skipping renewal payment email", organization.name)
        return

    plan = subscription.plan
    amount_display = f"Rs. {plan.price:,.2f}" if plan.price else "Rs. 999"
    fmt = "%B %d, %Y %I:%M %p"
    expired_at = subscription.expires_at.strftime(fmt) if subscription.expires_at else "N/A"
    grace_until = subscription.renewal_grace_until.strftime(fmt) if subscription.renewal_grace_until else "N/A"

    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173")
    payment_link = f"{frontend_url}/app/subscription"

    body_html = f"""
    <div style="text-align:center;margin-bottom:24px;">
        <div style="display:inline-block;background:#fef3c7;border-radius:50%;padding:16px;margin-bottom:12px;">
            <span style="font-size:32px;">&#x26A0;</span>
        </div>
        <h2 style="color:#1e293b;margin:0 0 4px;font-size:20px;">Subscription Renewal Required</h2>
        <p style="color:#64748b;margin:0;font-size:14px;">Your Premium subscription has expired and needs to be renewed.</p>
    </div>

    <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:16px;margin-bottom:20px;">
        <p style="color:#92400e;font-size:14px;margin:0;font-weight:600;">
            &#9200; You have until {grace_until} to renew
        </p>
        <p style="color:#a16207;font-size:13px;margin:6px 0 0;">
            Your premium features will remain active during this grace period. If payment is not received by the deadline, your organization will be downgraded to the Free plan.
        </p>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;width:40%;">Organization</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{organization.name}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Plan</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{plan.display_name}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Expired On</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;">{expired_at}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Renewal Amount</td>
            <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{amount_display}</td>
        </tr>
        <tr>
            <td style="padding:10px 0;color:#64748b;">Grace Period Ends</td>
            <td style="padding:10px 0;color:#1e293b;font-weight:600;">{grace_until}</td>
        </tr>
    </table>

    <div style="text-align:center;margin:24px 0 8px;">
        <a href="{payment_link}" style="display:inline-block;background:#f59e0b;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-size:15px;font-weight:700;">
            Pay Now via Khalti &mdash; {amount_display}
        </a>
    </div>

    <p style="color:#64748b;font-size:13px;text-align:center;margin-top:12px;">
        Click the button above to go to your subscription page and complete the payment via Khalti.
    </p>

    <p style="color:#94a3b8;font-size:12px;text-align:center;margin-top:16px;">
        If you no longer wish to renew, you can disable auto-renewal in your Subscription settings.
        Your organization will be downgraded to the Free plan after the grace period.
    </p>
    """

    html_body = build_branded_email(
        subtitle="Subscription Renewal Required",
        body_html=body_html,
    )

    plain_body = (
        f"Subscription Renewal Required — {organization.name}\\n\\n"
        f"Your Premium subscription has expired and needs to be renewed.\\n\\n"
        f"Organization: {organization.name}\\n"
        f"Plan: {plan.display_name}\\n"
        f"Expired On: {expired_at}\\n"
        f"Renewal Amount: {amount_display}\\n"
        f"Grace Period Ends: {grace_until}\\n\\n"
        f"You have until {grace_until} to renew. Premium features remain active during the grace period.\\n\\n"
        f"Pay now: {payment_link}\\n\\n"
        f"If payment is not received by the deadline, your organization will be downgraded to the Free plan.\\n\\n"
        f"Thank you for using Foulpraisal!"
    )

    try:
        send_mail_with_log(
            recipient=recipient,
            subject=f"Action Required: Renew Your Premium Subscription — {organization.name}",
            plain_body=plain_body,
            html_body=html_body,
            email_type="subscription_renewal_required",
            related_object_type="subscription",
            related_object_id=subscription.pk,
            fail_silently=True,
        )
    except Exception as exc:
        logger.error("Failed to send renewal payment email for org=%s: %s", organization.name, exc)
