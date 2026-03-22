from django.db import models
from django.utils import timezone


class Plan(models.Model):
    """Subscription plan: Free or Premium."""
    name = models.CharField(max_length=50, unique=True)
    display_name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    is_default = models.BooleanField(
        default=False,
        help_text="If True, new organizations are assigned this plan.",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["price"]

    def __str__(self):
        return self.display_name


class PlanFeature(models.Model):
    """A feature that can be included in a plan."""
    codename = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["codename"]

    def __str__(self):
        return self.codename


class PlanFeatureMapping(models.Model):
    """Maps features to plans."""
    plan = models.ForeignKey(Plan, on_delete=models.CASCADE, related_name="features")
    feature = models.ForeignKey(PlanFeature, on_delete=models.CASCADE, related_name="plans")

    class Meta:
        unique_together = ("plan", "feature")

    def __str__(self):
        return f"{self.plan.name} → {self.feature.codename}"


class OrganizationSubscription(models.Model):
    """
    Tracks an organization's current subscription.
    One active subscription per organization.
    """

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        INACTIVE = "inactive", "Inactive"
        EXPIRED = "expired", "Expired"

    organization = models.OneToOneField(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="subscription",
    )
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name="subscriptions")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    started_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "organization subscription"

    @property
    def is_active(self):
        return self.status == self.Status.ACTIVE

    @property
    def is_premium_valid(self):
        """True only if plan is Premium, status is active, and not expired."""
        if self.plan.name != "premium" or self.status != self.Status.ACTIVE:
            return False
        if self.expires_at and timezone.now() >= self.expires_at:
            return False
        return True

    def check_expiry(self):
        """Lazy expiry: if premium has passed expires_at, downgrade to Free."""
        if (
            self.plan.name == "premium"
            and self.status == self.Status.ACTIVE
            and self.expires_at
            and timezone.now() >= self.expires_at
        ):
            free_plan = Plan.objects.filter(name="free", is_active=True).first()
            if free_plan:
                self.plan = free_plan
            self.status = self.Status.EXPIRED
            self.save(update_fields=["plan", "status", "updated_at"])
            return True
        return False

    def __str__(self):
        return f"{self.organization.name} — {self.plan.display_name} ({self.status})"


class PaymentRecord(models.Model):
    """Tracks Khalti payment attempts for subscription upgrades."""

    class Status(models.TextChoices):
        INITIATED = "initiated", "Initiated"
        PENDING = "pending", "Pending"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"
        EXPIRED = "expired", "Expired"
        CANCELED = "canceled", "Canceled"
        REFUNDED = "refunded", "Refunded"

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="payment_records",
    )
    subscription = models.ForeignKey(
        OrganizationSubscription,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payments",
    )
    gateway = models.CharField(max_length=30, default="khalti")
    purchase_order_id = models.CharField(max_length=100, unique=True)
    purchase_order_name = models.CharField(max_length=200, blank=True, default="")
    pidx = models.CharField(max_length=100, blank=True, default="", db_index=True)
    transaction_id = models.CharField(max_length=100, blank=True, default="")
    amount = models.PositiveIntegerField(help_text="Amount in paisa")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.INITIATED)
    raw_initiate_response = models.JSONField(null=True, blank=True)
    raw_lookup_response = models.JSONField(null=True, blank=True)
    applied_to_subscription = models.BooleanField(
        default=False,
        help_text="True once this payment has been used to activate/extend a subscription. Prevents double-processing.",
    )
    created_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        related_name="payment_records",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.organization.name} — {self.gateway} — {self.status}"


class SubscriptionHistory(models.Model):
    """Audit log of subscription changes."""
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="subscription_history",
    )
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT)
    action = models.CharField(max_length=50)
    changed_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
    )
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.organization.name} — {self.action} to {self.plan.name}"
