import secrets
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils import timezone
from datetime import timedelta


def _default_expiry():
    return timezone.now() + timedelta(days=7)


def _default_otp_expiry():
    return timezone.now() + timedelta(minutes=10)


class Invitation(models.Model):
    """
    An invitation for a user to join an organization with a specific role.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        EXPIRED = "expired", "Expired"
        REVOKED = "revoked", "Revoked"

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="invitations",
    )
    email = models.EmailField()
    name = models.CharField(max_length=150, blank=True, default="")
    role = models.ForeignKey(
        "roles_permissions.Role",
        on_delete=models.PROTECT,
        related_name="invitations",
    )
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="sent_invitations",
    )
    token = models.CharField(max_length=128, unique=True, editable=False)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    expires_at = models.DateTimeField(default=_default_expiry)
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="accepted_invitations",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        if not self.token:
            self.token = secrets.token_urlsafe(48)
        super().save(*args, **kwargs)

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at

    @property
    def is_valid(self):
        return self.status == self.Status.PENDING and not self.is_expired

    def __str__(self):
        return f"Invite {self.email} → {self.organization.name} as {self.role.display_name}"


class InvitationOTP(models.Model):
    """
    OTP record for Level 2 invitation verification.
    Stores a hashed 6-digit code sent to the invitee's email.
    """
    invitation = models.ForeignKey(
        Invitation,
        on_delete=models.CASCADE,
        related_name="otps",
    )
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField(default=_default_otp_expiry)
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Store pending registration data (hashed password)
    pending_username = models.CharField(max_length=150)
    pending_password_hash = models.CharField(max_length=128)

    class Meta:
        ordering = ["-created_at"]

    def set_code(self, raw_code):
        self.code_hash = make_password(raw_code)

    def check_code(self, raw_code):
        return check_password(raw_code, self.code_hash)

    @property
    def is_expired(self):
        return timezone.now() > self.expires_at

    @property
    def is_usable(self):
        return not self.is_expired and self.consumed_at is None and self.attempts < self.max_attempts

    def __str__(self):
        return f"OTP for {self.invitation.email} (usable={self.is_usable})"
