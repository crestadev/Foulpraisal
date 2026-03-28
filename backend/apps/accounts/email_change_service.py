"""
Service layer for the secure email-change verification flow.
"""

from datetime import timedelta

from django.utils import timezone

from services.email import send_mail_with_log, build_branded_email
from services.otp import generate_code
from .models import EmailChangeRequest, User, normalize_email

CODE_EXPIRY_MINUTES = 10
MAX_ATTEMPTS = 5


def initiate_email_change(user: User, new_email: str) -> None:
    """Create (or replace) a pending email-change request and send the code."""
    new_email = normalize_email(new_email)
    if User.objects.exclude(pk=user.pk).filter(email=new_email).exists():
        raise ValueError("This email is already in use.")

    code = generate_code()

    # Delete any existing request for this user
    EmailChangeRequest.objects.filter(user=user).delete()

    EmailChangeRequest.objects.create(
        user=user,
        pending_email=new_email,
        code_hash=EmailChangeRequest.hash_code(code),
        expires_at=timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES),
    )

    _send_verification_email(user, new_email, code)


def verify_email_change(user: User, code: str) -> None:
    """Verify the OTP and finalize the email change."""
    try:
        req = EmailChangeRequest.objects.get(user=user)
    except EmailChangeRequest.DoesNotExist:
        raise ValueError("No pending email change request.")

    if req.is_expired():
        req.delete()
        raise ValueError("Verification code has expired. Please request a new one.")

    if req.attempts >= MAX_ATTEMPTS:
        req.delete()
        raise ValueError("Too many failed attempts. Please request a new code.")

    if not req.check_code(code):
        req.attempts += 1
        req.save(update_fields=["attempts"])
        remaining = MAX_ATTEMPTS - req.attempts
        raise ValueError(f"Invalid code. {remaining} attempt(s) remaining.")

    # Check uniqueness again at the moment of change
    pending = normalize_email(req.pending_email)
    if User.objects.exclude(pk=user.pk).filter(email=pending).exists():
        req.delete()
        raise ValueError("This email is now taken by another account.")

    old_email = user.email
    user.email = pending
    user.save(update_fields=["email"])
    req.delete()

    _send_change_confirmation(user, old_email, user.email)


def resend_email_change_code(user: User) -> None:
    """Re-generate the code and send it again."""
    try:
        req = EmailChangeRequest.objects.get(user=user)
    except EmailChangeRequest.DoesNotExist:
        raise ValueError("No pending email change request.")

    code = generate_code()
    req.code_hash = EmailChangeRequest.hash_code(code)
    req.attempts = 0
    req.expires_at = timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES)
    req.save(update_fields=["code_hash", "attempts", "expires_at"])

    _send_verification_email(user, req.pending_email, code)


def cancel_email_change(user: User) -> None:
    """Cancel any pending email-change request."""
    deleted, _ = EmailChangeRequest.objects.filter(user=user).delete()
    if not deleted:
        raise ValueError("No pending email change request to cancel.")


# ── Email helpers ────────────────────────────────────────────────────


def _send_verification_email(user: User, new_email: str, code: str) -> None:
    subject = "Foulpraisal — Verify your new email address"
    body = f"""\
        <h2 style="color:#1e293b;margin-top:0;">Verify Your New Email</h2>
        <p style="color:#475569;line-height:1.6;">
            Hi <strong>{user.username}</strong>, use the code below to verify
            <strong>{new_email}</strong> as your new email address.
        </p>
        <div style="text-align:center;margin:30px 0;">
            <span style="display:inline-block;background:#f1f5f9;border:2px dashed #EC8864;padding:16px 40px;border-radius:12px;font-size:32px;font-weight:700;letter-spacing:8px;color:#1e293b;">
                {code}
            </span>
        </div>
        <p style="color:#94a3b8;font-size:13px;">
            This code expires in <strong>{CODE_EXPIRY_MINUTES} minutes</strong>. Do not share it with anyone.
        </p>
        <p style="color:#cbd5e1;font-size:12px;text-align:center;">
            If you didn&rsquo;t request this, you can safely ignore this email.
        </p>"""
    html_message = build_branded_email(subtitle="Email Change Verification", body_html=body)
    plain_message = (
        f"Your Foulpraisal email-change verification code: {code}\n\n"
        f"Use this code to verify {new_email} as your new email address.\n"
        f"This code expires in {CODE_EXPIRY_MINUTES} minutes.\n"
    )
    send_mail_with_log(
        recipient=new_email,
        subject=subject,
        plain_body=plain_message,
        html_body=html_message,
        email_type="email_change_verification",
        related_object_type="user",
        related_object_id=user.pk,
        sent_by=user,
    )


def _send_change_confirmation(user: User, old_email: str, new_email: str) -> None:
    """Notify old email that the account email was changed."""
    subject = "Your Foulpraisal account email was changed"
    body = f"""\
        <h2 style="color:#1e293b;margin-top:0;">Email Changed</h2>
        <p style="color:#475569;line-height:1.6;">
            Hi <strong>{user.username}</strong>, your Foulpraisal account email was changed
            from <strong>{old_email}</strong> to a new address.
        </p>
        <p style="color:#dc2626;line-height:1.6;font-weight:600;">
            If you did not make this change, contact support immediately.
        </p>"""
    html_message = build_branded_email(subtitle="Security Notice", body_html=body)
    plain_message = (
        f"Your Foulpraisal account email was changed from {old_email}.\n"
        f"If you did not make this change, contact support immediately.\n"
    )
    send_mail_with_log(
        recipient=old_email,
        subject=subject,
        plain_body=plain_message,
        html_body=html_message,
        email_type="email_change_notification",
        related_object_type="user",
        related_object_id=user.pk,
        sent_by=user,
    )

    # Also notify the new email address
    _send_new_email_active(user, new_email)


def _send_new_email_active(user: User, new_email: str) -> None:
    """Confirm to the new email that it is now active on the account."""
    subject = "Your new Foulpraisal email is now active"
    body = f"""\
        <h2 style="color:#1e293b;margin-top:0;">Email Confirmed</h2>
        <p style="color:#475569;line-height:1.6;">
            Hi <strong>{user.username}</strong>, your email address
            <strong>{new_email}</strong> is now the primary email on
            your Foulpraisal account.
        </p>
        <p style="color:#94a3b8;font-size:13px;">
            If you did not make this change, contact support immediately.
        </p>"""
    html_message = build_branded_email(subtitle="Account Update", body_html=body)
    plain_message = (
        f"Your email {new_email} is now the primary email on your Foulpraisal account.\n"
        f"If you did not make this change, contact support immediately.\n"
    )
    send_mail_with_log(
        recipient=new_email,
        subject=subject,
        plain_body=plain_message,
        html_body=html_message,
        email_type="email_change_confirmed",
        related_object_type="user",
        related_object_id=user.pk,
        sent_by=user,
        fail_silently=True,
    )

