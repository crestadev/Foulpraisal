"""
Email notifications for support thread events.
"""

import logging

from django.conf import settings
from django.core.mail import send_mail

from apps.communications.models import EmailLog
from ..models import ContactRequest

logger = logging.getLogger(__name__)

FOULPRAISAL_SUPPORT = getattr(settings, "FOULPRAISAL_SUPPORT", {})
FRONTEND_BASE_URL = getattr(settings, "FRONTEND_BASE_URL", "http://localhost:5173")


def send_reply_notification(contact_req, reply, replier):
    """
    Send email notification when a reply is posted.
    Requester replies → notify admin/support.
    Admin/support replies → notify requester.
    """
    if not getattr(settings, "EMAIL_HOST_USER", ""):
        logger.debug("Email not configured — skipping reply notification.")
        return

    is_sender = (replier.id == contact_req.sender_id)
    recipient_email, subject, body = _build_reply_email(contact_req, reply, is_sender)
    if not recipient_email:
        return

    try:
        send_mail(
            subject=subject,
            message=body,
            from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@foulpraisal.com"),
            recipient_list=[recipient_email],
            fail_silently=False,
        )
        reply.email_sent = True
        reply.save(update_fields=["email_sent"])

        EmailLog.objects.create(
            recipient_email=recipient_email,
            subject=subject,
            email_type="reply_notification",
            status=EmailLog.Status.SENT,
            related_object_type="contact_reply",
            related_object_id=reply.pk,
            sent_by=replier,
        )
        logger.info("Reply notification sent to %s for thread %s", recipient_email, contact_req.pk)
    except Exception as exc:
        logger.error("Failed to send reply notification: %s", exc)
        try:
            EmailLog.objects.create(
                recipient_email=recipient_email,
                subject=subject,
                email_type="reply_notification",
                status=EmailLog.Status.FAILED,
                error_message=str(exc),
                related_object_type="contact_reply",
                related_object_id=reply.pk,
                sent_by=replier,
            )
        except Exception:
            pass


def _build_reply_email(contact_req, reply, is_sender: bool):
    """Build recipient, subject, and body for a reply notification."""
    from ..views import resolve_org_contact_email

    status_label = contact_req.get_status_display()
    thread_link = _get_thread_link(contact_req, is_sender)

    if is_sender:
        # Requester replied → notify admin/support
        if contact_req.target_type == ContactRequest.TargetType.PRODUCT_SUPPORT:
            recipient = FOULPRAISAL_SUPPORT.get("email")
            subject = f"New reply on support request: {contact_req.subject}"
        else:
            org = contact_req.sender_organization
            if not org:
                return None, None, None
            recipient, _ = resolve_org_contact_email(org)
            if not recipient:
                logger.error("No contact email for org %s on reply to thread %s.", org.name, contact_req.pk)
                return None, None, None
            subject = f"New reply from member: {contact_req.subject}"
    else:
        # Admin/support replied → notify requester
        recipient = contact_req.sender_email
        if contact_req.target_type == ContactRequest.TargetType.PRODUCT_SUPPORT:
            subject = "Reply to your Foulpraisal support request"
        else:
            subject = "Reply from your organization administrator"

    body = (
        f"Your support request has been updated.\n\n"
        f"Subject: {contact_req.subject}\n"
        f"Status: {status_label}\n"
        f"Reply from: {reply.author_name}\n\n"
        f"──────────────────────────────\n"
        f"{reply.message}\n"
        f"──────────────────────────────\n\n"
    )

    # Only include the app link for registered users (public visitors have no account)
    if is_sender or contact_req.sender_id:
        body += f"View the full conversation: {thread_link}\n"
        body += "Log in to Foulpraisal to reply."
    else:
        body += "We will get back to you if further follow-up is needed."

    return recipient, subject, body


def _get_thread_link(contact_req, is_sender: bool) -> str:
    """Generate a link back to the thread in the app."""
    if is_sender:
        return f"{FRONTEND_BASE_URL}/request-history"
    return f"{FRONTEND_BASE_URL}/support-inbox"
