"""
Centralized email sending with audit logging.
All email sending across the backend should use send_mail_with_log().
"""
import logging

from django.conf import settings
from django.core.mail import EmailMessage

from apps.communications.models import EmailLog

logger = logging.getLogger(__name__)


# ── Shared branded email template ────────────────────────────────────

def build_branded_email(*, subtitle="", body_html=""):
    """
    Return a complete HTML email string using the Foulpraisal brand.

    The header uses a text-based wordmark (Foul + coral "praisal") that
    renders reliably in every email client — no external image required.
    """
    return f"""\
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#f8fafc;">
    <div style="background:linear-gradient(135deg,#1e293b 0%,#0f172a 100%);padding:32px 30px 24px;border-radius:12px 12px 0 0;text-align:center;">
        <h1 style="margin:0;font-size:26px;font-weight:800;letter-spacing:-0.5px;">
            <span style="color:#ffffff;">Foul</span><span style="color:#EC8864;">praisal</span>
        </h1>
        {f'<p style="color:#94a3b8;margin:8px 0 0;font-size:13px;">{subtitle}</p>' if subtitle else ''}
    </div>
    <div style="background:#ffffff;padding:30px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;">
        {body_html}
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px;">
        <p style="color:#cbd5e1;font-size:11px;text-align:center;margin:0;">
            &copy; Foulpraisal &mdash; Football Analysis Platform
        </p>
    </div>
</body>
</html>"""


def send_mail_with_log(
    *,
    recipient,
    subject,
    plain_body,
    html_body,
    email_type,
    related_object_type="",
    related_object_id=None,
    sent_by=None,
    fail_silently=False,
    attachments=None,
):
    """
    Send an email and create an EmailLog record.

    attachments: optional list of (filename, content_bytes, mimetype) tuples.
    Raises the underlying exception unless fail_silently=True.
    """
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@foulpraisal.com")
    try:
        msg = EmailMessage(
            subject=subject,
            body=html_body,
            from_email=from_email,
            to=[recipient],
        )
        msg.content_subtype = "html"
        if attachments:
            for filename, content, mimetype in attachments:
                msg.attach(filename, content, mimetype)
        msg.send(fail_silently=False)
        EmailLog.objects.create(
            recipient_email=recipient,
            subject=subject,
            email_type=email_type,
            status=EmailLog.Status.SENT,
            related_object_type=related_object_type,
            related_object_id=related_object_id,
            sent_by=sent_by,
        )
        logger.info("%s email sent to %s", email_type, recipient)
    except Exception as exc:
        EmailLog.objects.create(
            recipient_email=recipient,
            subject=subject,
            email_type=email_type,
            status=EmailLog.Status.FAILED,
            error_message=str(exc),
            related_object_type=related_object_type,
            related_object_id=related_object_id,
            sent_by=sent_by,
        )
        logger.error("Failed to send %s email to %s: %s", email_type, recipient, exc)
        if not fail_silently:
            raise
