from django.db import models
from django.contrib.auth.models import User
from .features import PLAN_FEATURES
from django.conf import settings



class Organisation(models.Model):
    PLAN_FREE = "FREE"
    PLAN_PREMIUM = "PREMIUM"
    PLAN_CHOICES = [
        (PLAN_FREE, "Free"),
        (PLAN_PREMIUM, "Premium"),
    ]

    name = models.CharField(max_length=255, unique=True)
    plan = models.CharField(max_length=10, choices=PLAN_CHOICES, default=PLAN_FREE)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.name} ({self.plan})"

    def has_feature(self, feature_name: str) -> bool:
        allowed = PLAN_FEATURES.get(self.plan, set())
        return feature_name in allowed


class UserProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    organisation = models.ForeignKey(Organisation, on_delete=models.PROTECT, related_name="users")

    def __str__(self):
        return f"{self.user.username} -> {self.organisation.name}"

class PremiumUpgradeRequest(models.Model):
    STATUS_PENDING = "PENDING"
    STATUS_APPROVED = "APPROVED"
    STATUS_REJECTED = "REJECTED"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_REJECTED, "Rejected"),
    ]

    organisation = models.ForeignKey("accounts.Organisation", on_delete=models.CASCADE, related_name="upgrade_requests")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_PENDING)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.organisation.name} - {self.status}"

    organisation = models.ForeignKey(Organisation, on_delete=models.CASCADE, related_name="upgrade_requests")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=STATUS_PENDING)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.organisation.name} - {self.status}"
