"""
Service layer for the registration email-verification flow.

Flow:
  1. User registers → account created with email_verified=False.
  2. A 6-digit OTP is emailed to their address.
  3. User submits the code → email_verified set to True, account is fully active.
"""

from datetime import timedelta

from django.utils import timezone

from services.email import send_mail_with_log, build_branded_email
from services.otp import generate_code
from .models import EmailVerificationRequest, User

CODE_EXPIRY_MINUTES = 10
MAX_ATTEMPTS = 5


def create_verification(user: User) -> None:
    """Create a verification request and email the OTP code."""
    code = generate_code()

    EmailVerificationRequest.objects.filter(user=user).delete()

    EmailVerificationRequest.objects.create(
        user=user,
        code_hash=EmailVerificationRequest.hash_code(code),
        expires_at=timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES),
    )

    _send_verification_email(user, code)


def verify_email(user: User, code: str) -> None:
    """Verify the OTP and mark the user's email as verified."""
    try:
        req = EmailVerificationRequest.objects.get(user=user)
    except EmailVerificationRequest.DoesNotExist:
        raise ValueError("No pending verification request.")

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

    user.email_verified = True
    user.save(update_fields=["email_verified"])
    req.delete()


def resend_verification(user: User) -> None:
    """Re-generate and re-send the verification code."""
    if user.email_verified:
        raise ValueError("Email is already verified.")

    code = generate_code()

    req, created = EmailVerificationRequest.objects.get_or_create(
        user=user,
        defaults={
            "code_hash": EmailVerificationRequest.hash_code(code),
            "expires_at": timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES),
        },
    )
    if not created:
        req.code_hash = EmailVerificationRequest.hash_code(code)
        req.attempts = 0
        req.expires_at = timezone.now() + timedelta(minutes=CODE_EXPIRY_MINUTES)
        req.save(update_fields=["code_hash", "attempts", "expires_at"])

    _send_verification_email(user, code)


# ── Email helpers ────────────────────────────────────────────────────


def _send_verification_email(user: User, code: str) -> None:
    subject = "Foulpraisal — Verify your email address"
    body = f"""\
        <h2 style="color:#1e293b;margin-top:0;">Verify Your Email</h2>
        <p style="color:#475569;line-height:1.6;">
            Hi <strong>{user.username}</strong>, thanks for registering!
            Use the code below to verify your email address.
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
            If you didn&rsquo;t create this account, you can safely ignore this email.
        </p>"""
    html_message = build_branded_email(
        subtitle="Email Verification", body_html=body
    )
    plain_message = (
        f"Your Foulpraisal email verification code: {code}\n\n"
        f"Use this code to verify your email address.\n"
        f"This code expires in {CODE_EXPIRY_MINUTES} minutes.\n"
    )
    send_mail_with_log(
        recipient=user.email,
        subject=subject,
        plain_body=plain_message,
        html_body=html_message,
        email_type="registration_email_verification",
        related_object_type="user",
        related_object_id=user.pk,
    )
