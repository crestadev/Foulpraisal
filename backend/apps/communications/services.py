"""
Email sending service for Foulpraisal.
Handles Gmail SMTP sending with proper logging and error handling.
"""
import logging
from django.conf import settings
from django.core.mail import send_mail
from django.template.loader import render_to_string
from django.utils.html import strip_tags

from .models import EmailLog
from services.email import build_branded_email

logger = logging.getLogger(__name__)


def send_invitation_email(invitation):
    """
    Send an invitation email to the invited user.
    Uses Gmail SMTP configured in settings.
    """
    frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173")
    accept_url = f"{frontend_url}/invite/accept/{invitation.token}"

    subject = f"You're invited to join {invitation.organization.name} on Foulpraisal"

    html_message = build_branded_email(
        subtitle="Football Analysis Platform",
        body_html=f"""\
            <h2 style="color:#1e293b;margin-top:0;">You've Been Invited!</h2>
            <p style="color:#475569;line-height:1.6;">
                {"<strong>" + invitation.invited_by.username + "</strong> has" if invitation.invited_by else "You have been"}
                invited you to join <strong>{invitation.organization.name}</strong>
                as a <strong>{invitation.role.display_name}</strong>.
            </p>
            {"<p style='color:#475569;'>Name: <strong>" + invitation.name + "</strong></p>" if invitation.name else ""}
            <div style="text-align:center;margin:30px 0;">
                <a href="{accept_url}"
                   style="display:inline-block;background:#EC8864;color:#ffffff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:600;font-size:16px;">
                    Accept Invitation
                </a>
            </div>
            <p style="color:#94a3b8;font-size:13px;margin-top:20px;">
                This invitation expires on {invitation.expires_at.strftime('%B %d, %Y at %I:%M %p UTC')}.
            </p>
            <p style="color:#94a3b8;font-size:13px;">
                If you didn't expect this invitation, you can safely ignore this email.
            </p>
            <p style="color:#cbd5e1;font-size:12px;text-align:center;">
                If the button doesn't work, copy and paste this link:<br>
                <a href="{accept_url}" style="color:#EC8864;word-break:break-all;">{accept_url}</a>
            </p>""",
    )

    plain_message = (
        f"You're invited to join {invitation.organization.name} on Foulpraisal!\n\n"
        f"Role: {invitation.role.display_name}\n\n"
        f"Accept your invitation: {accept_url}\n\n"
        f"This invitation expires on {invitation.expires_at.strftime('%B %d, %Y at %I:%M %p UTC')}.\n"
    )

    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@foulpraisal.com")

    # Validate SMTP credentials are configured
    if not getattr(settings, "EMAIL_HOST_USER", ""):
        error_msg = (
            "EMAIL_HOST_USER is not configured. "
            "Set EMAIL_HOST_USER and EMAIL_HOST_PASSWORD in backend/.env "
            "with your Gmail address and app password."
        )
        EmailLog.objects.create(
            recipient_email=invitation.email,
            subject=subject,
            email_type="invitation",
            status=EmailLog.Status.FAILED,
            error_message=error_msg,
            related_object_type="invitation",
            related_object_id=invitation.pk,
            sent_by=invitation.invited_by,
        )
        logger.error("Email not configured: %s", error_msg)
        raise RuntimeError(error_msg)

    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=from_email,
            recipient_list=[invitation.email],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(
            recipient_email=invitation.email,
            subject=subject,
            email_type="invitation",
            status=EmailLog.Status.SENT,
            related_object_type="invitation",
            related_object_id=invitation.pk,
            sent_by=invitation.invited_by,
        )
        logger.info("Invitation email sent to %s", invitation.email)
    except Exception as exc:
        EmailLog.objects.create(
            recipient_email=invitation.email,
            subject=subject,
            email_type="invitation",
            status=EmailLog.Status.FAILED,
            error_message=str(exc),
            related_object_type="invitation",
            related_object_id=invitation.pk,
            sent_by=invitation.invited_by,
        )
        logger.error("Failed to send invitation email to %s: %s", invitation.email, exc)
        raise


def send_otp_email(invitation, otp_code):
    """
    Send a 6-digit OTP verification email to the invited user.
    """
    subject = f"Your verification code for {invitation.organization.name}"

    html_message = build_branded_email(
        subtitle="Email Verification",
        body_html=f"""\
            <h2 style="color:#1e293b;margin-top:0;">Verify Your Email</h2>
            <p style="color:#475569;line-height:1.6;">
                Use the code below to complete your registration for
                <strong>{invitation.organization.name}</strong>.
            </p>
            <div style="text-align:center;margin:30px 0;">
                <span style="display:inline-block;background:#f1f5f9;border:2px dashed #EC8864;padding:16px 40px;border-radius:12px;font-size:32px;font-weight:700;letter-spacing:8px;color:#1e293b;">
                    {otp_code}
                </span>
            </div>
            <p style="color:#94a3b8;font-size:13px;">
                This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
            </p>
            <p style="color:#cbd5e1;font-size:12px;text-align:center;">
                If you didn't request this code, you can safely ignore this email.
            </p>""",
    )

    plain_message = (
        f"Your Foulpraisal verification code: {otp_code}\n\n"
        f"Use this code to complete your registration for {invitation.organization.name}.\n"
        f"This code expires in 10 minutes.\n"
    )

    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@foulpraisal.com")

    if not getattr(settings, "EMAIL_HOST_USER", ""):
        error_msg = "EMAIL_HOST_USER is not configured."
        EmailLog.objects.create(
            recipient_email=invitation.email,
            subject=subject,
            email_type="otp_verification",
            status=EmailLog.Status.FAILED,
            error_message=error_msg,
            related_object_type="invitation",
            related_object_id=invitation.pk,
            sent_by=invitation.invited_by,
        )
        logger.error("Email not configured: %s", error_msg)
        raise RuntimeError(error_msg)

    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=from_email,
            recipient_list=[invitation.email],
            html_message=html_message,
            fail_silently=False,
        )
        EmailLog.objects.create(
            recipient_email=invitation.email,
            subject=subject,
            email_type="otp_verification",
            status=EmailLog.Status.SENT,
            related_object_type="invitation",
            related_object_id=invitation.pk,
            sent_by=invitation.invited_by,
        )
        logger.info("OTP email sent to %s", invitation.email)
    except Exception as exc:
        EmailLog.objects.create(
            recipient_email=invitation.email,
            subject=subject,
            email_type="otp_verification",
            status=EmailLog.Status.FAILED,
            error_message=str(exc),
            related_object_type="invitation",
            related_object_id=invitation.pk,
            sent_by=invitation.invited_by,
        )
        logger.error("Failed to send OTP email to %s: %s", invitation.email, exc)
        raise
