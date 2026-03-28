import hashlib
import os
import secrets

from django.contrib.auth.models import AbstractUser
from django.conf import settings
from django.db import models
from django.db.models.signals import pre_save, post_delete
from django.dispatch import receiver
from django.utils import timezone


def normalize_email(email: str) -> str:
    """Normalize email: strip whitespace, lowercase entire address."""
    if not email:
        return email
    return email.strip().lower()


class User(AbstractUser):
    """
    Custom user extended with organization membership and system-owner flag.
    The legacy 'role' CharField is kept for backward compatibility with
    existing views/templates but is no longer the source of truth — the
    new role system lives in roles_permissions.UserRole.
    """

    class Role(models.TextChoices):
        ADMIN = "admin", "Administrator"
        REFEREE = "referee", "Referee"
        ANALYST = "analyst", "Analyst"
        COACH = "coach", "Coach"

    class Visibility(models.TextChoices):
        PRIVATE = "private", "Only me"
        ORG_ADMIN_ONLY = "org_admin_only", "Org admin only"
        SYSTEM_OWNER_ONLY = "system_owner_only", "System owner only"
        ORG_ADMIN_AND_OWNER = "org_admin_and_owner", "Org admin & system owner"

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.ANALYST,
        help_text="Legacy role field. New RBAC uses roles_permissions.UserRole.",
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="members",
    )
    is_system_owner = models.BooleanField(
        default=False,
        help_text="Global super-admin with access to the owner portal.",
    )
    is_active_member = models.BooleanField(
        default=True,
        help_text="Can be deactivated by org admin without deleting the account.",
    )
    phone = models.CharField(
        max_length=30,
        blank=True,
        default="",
        help_text="Optional phone number for contact purposes.",
    )
    name_visibility = models.CharField(
        max_length=30,
        choices=Visibility.choices,
        default=Visibility.ORG_ADMIN_AND_OWNER,
        help_text="Who can see this user's full name (first + last).",
    )
    first_name_visibility = models.CharField(
        max_length=30,
        choices=Visibility.choices,
        default=Visibility.ORG_ADMIN_AND_OWNER,
        help_text="(Legacy) Kept for migration compat — use name_visibility.",
    )
    last_name_visibility = models.CharField(
        max_length=30,
        choices=Visibility.choices,
        default=Visibility.ORG_ADMIN_AND_OWNER,
        help_text="(Legacy) Kept for migration compat — use name_visibility.",
    )
    phone_visibility = models.CharField(
        max_length=30,
        choices=Visibility.choices,
        default=Visibility.ORG_ADMIN_AND_OWNER,
        help_text="Who can see this user's phone number.",
    )
    theme = models.CharField(
        max_length=10,
        choices=[("light", "Light"), ("dark", "Dark")],
        default="light",
        help_text="UI appearance preference.",
    )
    email = models.EmailField(
        "email address",
        unique=True,
        error_messages={"unique": "A user with this email already exists."},
    )
    profile_picture = models.ImageField(
        upload_to="profile_pictures/",
        null=True,
        blank=True,
        help_text="Profile picture for organization users. Not used by system owners.",
    )

    def __str__(self):
        org_name = self.organization.name if self.organization else "No Org"
        return f"{self.username} ({org_name})"


class EmailChangeRequest(models.Model):
    """Pending email-change verification."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="email_change_request",
    )
    pending_email = models.EmailField()
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"EmailChange: {self.user.username} → {self.pending_email}"

    @staticmethod
    def hash_code(code: str) -> str:
        return hashlib.sha256(code.encode()).hexdigest()

    def is_expired(self) -> bool:
        return timezone.now() > self.expires_at

    def check_code(self, code: str) -> bool:
        return self.code_hash == self.hash_code(code)


class PasswordResetRequest(models.Model):
    """
    Code-verified password-reset request.

    Flow:
      1. User requests reset → 6-digit code emailed, hash stored here.
      2. User submits code → verified, short-lived reset_token issued.
      3. User sets new password with reset_token → consumed.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_requests",
    )
    code_hash = models.CharField(max_length=64, help_text="SHA-256 hash of the 6-digit code.")
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    is_verified = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)
    reset_token_hash = models.CharField(
        max_length=64, blank=True, default="", db_index=True,
        help_text="SHA-256 hash of the short-lived reset token issued after code verification.",
    )
    is_consumed = models.BooleanField(default=False)
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"PasswordReset: {self.user.username} (verified={self.is_verified})"

    @staticmethod
    def hash_value(value: str) -> str:
        return hashlib.sha256(value.encode()).hexdigest()

    def is_expired(self) -> bool:
        return timezone.now() > self.expires_at

    def check_code(self, code: str) -> bool:
        return self.code_hash == self.hash_value(code)


def field_visible_to(visibility: str, *, viewer_is_org_admin: bool, viewer_is_system_owner: bool) -> bool:
    """Return True if the visibility setting allows the viewer to see a field."""
    V = User.Visibility
    if visibility == V.PRIVATE:
        return False
    if visibility == V.ORG_ADMIN_ONLY:
        return viewer_is_org_admin
    if visibility == V.SYSTEM_OWNER_ONLY:
        return viewer_is_system_owner
    if visibility == V.ORG_ADMIN_AND_OWNER:
        return viewer_is_org_admin or viewer_is_system_owner
    return False


# ─── Profile picture cleanup signals ────────────────────────────────

@receiver(pre_save, sender=User)
def _normalize_user_email(sender, instance, **kwargs):
    """Normalize email before every save."""
    if instance.email:
        instance.email = normalize_email(instance.email)


@receiver(pre_save, sender=User)
def _delete_old_profile_picture(sender, instance, **kwargs):
    """Remove old profile picture file from disk when a new one is uploaded."""
    if not instance.pk:
        return
    try:
        old = User.objects.get(pk=instance.pk)
    except User.DoesNotExist:
        return
    if old.profile_picture and old.profile_picture != instance.profile_picture:
        if os.path.isfile(old.profile_picture.path):
            os.remove(old.profile_picture.path)


@receiver(post_delete, sender=User)
def _delete_profile_picture_on_delete(sender, instance, **kwargs):
    """Remove profile picture file from disk when the user account is deleted."""
    if instance.profile_picture:
        if os.path.isfile(instance.profile_picture.path):
            os.remove(instance.profile_picture.path)
