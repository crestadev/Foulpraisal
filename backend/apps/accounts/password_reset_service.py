"""
Service layer for the OTP-verified password-reset flow.

Flow:
  1. request_password_reset(email) — 6-digit code emailed (silent for unknown).
  2. verify_reset_code(email, code) — verifies code, issues short-lived reset_token.
  3. resend_reset_code(email) — new code, invalidates old (silent for unknown).
  4. confirm_password_reset(reset_token, new_password) — sets password, consumes token.
"""

import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone

from services.email import send_mail_with_log, build_branded_email
from services.otp import generate_code
from .models import PasswordResetRequest, normalize_email

User = get_user_model()

CODE_EXPIRY_MINUTES = 15
MAX_ATTEMPTS = 5
RESET_TOKEN_BYTES = 32
RESET_TOKEN_EXPIRY_MINUTES = 10


def request_password_reset(email: str) -> None:
    """
    Create a reset code and email it.
    Never raises for unknown email (prevents account enumeration).
    """
    try:
        user = User.objects.get(email=normalize_email(email))
    except User.DoesNotExist:
        return

    PasswordResetRequest.objects.filter(user=user, is_consumed=False).delete()

    code = generate_code()

    PasswordResetRequest.objects.create(
        user=user,
        code_hash=PasswordResetRequest.hash_value(code),
        expires_at=timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES),
    )

    _send_code_email(user, code)


def verify_reset_code(email: str, code: str) -> str:
    """
    Verify the 6-digit code. On success marks the request verified,
    issues a short-lived reset_token, and returns it.
    """
    try:
        user = User.objects.get(email=normalize_email(email))
    except User.DoesNotExist:
        raise ValueError("Invalid code.")

    try:
        req = PasswordResetRequest.objects.get(
            user=user, is_verified=False, is_consumed=False,
        )
    except PasswordResetRequest.DoesNotExist:
        raise ValueError("No pending reset request. Please request a new code.")

    if req.is_expired():
        req.delete()
        raise ValueError("This code has expired. Please request a new one.")

    if req.attempts >= MAX_ATTEMPTS:
        req.delete()
        raise ValueError("Too many failed attempts. Please request a new code.")

    if not req.check_code(code):
        req.attempts += 1
        req.save(update_fields=["attempts"])
        remaining = MAX_ATTEMPTS - req.attempts
        raise ValueError(f"Invalid code. {remaining} attempt(s) remaining.")

    reset_token = secrets.token_urlsafe(RESET_TOKEN_BYTES)
    req.is_verified = True
    req.verified_at = timezone.now()
    req.reset_token_hash = PasswordResetRequest.hash_value(reset_token)
    req.expires_at = timezone.now() + timedelta(minutes=RESET_TOKEN_EXPIRY_MINUTES)
    req.save(update_fields=[
        "is_verified", "verified_at", "reset_token_hash", "expires_at",
    ])

    return reset_token


def resend_reset_code(email: str) -> None:
    """Re-generate the code and send it. Silent for unknown email."""
    try:
        user = User.objects.get(email=normalize_email(email))
    except User.DoesNotExist:
        return

    PasswordResetRequest.objects.filter(user=user, is_consumed=False).delete()

    code = generate_code()

    PasswordResetRequest.objects.create(
        user=user,
        code_hash=PasswordResetRequest.hash_value(code),
        expires_at=timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES),
    )

    _send_code_email(user, code)


def confirm_password_reset(reset_token: str, new_password: str) -> None:
    """Validate reset_token, set new password, mark consumed."""
    token_hash = PasswordResetRequest.hash_value(reset_token)
    try:
        req = PasswordResetRequest.objects.select_related("user").get(
            reset_token_hash=token_hash,
            is_verified=True,
            is_consumed=False,
        )
    except PasswordResetRequest.DoesNotExist:
        raise ValueError("Invalid or expired reset session. Please start over.")

    if req.is_expired():
        req.delete()
        raise ValueError("Reset session has expired. Please start over.")

    user = req.user
    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        raise ValueError(" ".join(exc.messages)) from exc

    user.set_password(new_password)
    user.save(update_fields=["password"])

    req.is_consumed = True
    req.consumed_at = timezone.now()
    req.save(update_fields=["is_consumed", "consumed_at"])

    PasswordResetRequest.objects.filter(
        user=user, is_consumed=False,
    ).exclude(pk=req.pk).delete()

    _send_password_changed_email(user)


def _send_code_email(user, code: str) -> None:
    subject = "Your Foulpraisal password reset code"
    body = f"""\
        <h2 style="color:#1e293b;margin-top:0;">Your Verification Code</h2>
        <p style="color:#475569;line-height:1.6;">
            We received a request to reset the password for your account
            (<strong>{user.email}</strong>).
            Use the code below to verify your identity.
        </p>
        <div style="text-align:center;margin:30px 0;">
            <span style="display:inline-block;background:#f1f5f9;border:2px dashed #EC8864;padding:16px 40px;border-radius:12px;font-size:32px;font-weight:700;letter-spacing:8px;color:#1e293b;">
                {code}
            </span>
        </div>
        <p style="color:#94a3b8;font-size:13px;margin-top:20px;">
            This code expires in <strong>{CODE_EXPIRY_MINUTES} minutes</strong>.
            Do not share it with anyone.
        </p>
        <p style="color:#94a3b8;font-size:13px;">
            If you did not request this, you can safely ignore this email.
            Your password will not be changed.
        </p>"""
    html_message = build_branded_email(subtitle="Password Reset", body_html=body)
    plain_message = (
        f"Your Foulpraisal password reset code: {code}\n\n"
        f"Use this code to verify your identity and reset your password.\n"
        f"This code expires in {CODE_EXPIRY_MINUTES} minutes.\n"
        f"If you did not request this, ignore this email.\n"
    )
    send_mail_with_log(
        recipient=user.email,
        subject=subject,
        plain_body=plain_message,
        html_body=html_message,
        email_type="password_reset",
        related_object_type="user",
        related_object_id=user.pk,
    )


def _send_password_changed_email(user) -> None:
    subject = "Your Foulpraisal password was changed"
    now_str = timezone.now().strftime("%B %d, %Y at %I:%M %p UTC")
    body = f"""\
        <h2 style="color:#1e293b;margin-top:0;">Password Changed</h2>
        <p style="color:#475569;line-height:1.6;">
            The password for your Foulpraisal account
            (<strong>{user.email}</strong>) was successfully changed
            on {now_str}.
        </p>
        <p style="color:#dc2626;line-height:1.6;font-weight:600;">
            If you did not make this change, reset your password immediately
            and contact support.
        </p>"""
    html_message = build_branded_email(subtitle="Security Notice", body_html=body)
    plain_message = (
        f"Your Foulpraisal password was successfully changed for {user.email} on {now_str}.\n\n"
        f"If you did not make this change, reset your password immediately and contact support.\n"
    )
    send_mail_with_log(
        recipient=user.email,
        subject=subject,
        plain_body=plain_message,
        html_body=html_message,
        email_type="password_changed",
        related_object_type="user",
        related_object_id=user.pk,
        fail_silently=True,
    )
