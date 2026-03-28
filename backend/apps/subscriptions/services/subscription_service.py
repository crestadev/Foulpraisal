"""
Central subscription service layer.
All subscription business logic lives here — views call these functions.
"""
from datetime import timedelta, date

from django.db import transaction
from django.utils import timezone

from apps.subscriptions.models import (
    Plan,
    OrganizationSubscription,
    SubscriptionHistory,
    Usage,
)

PREMIUM_DURATION_DAYS = 365
FREE_UPLOAD_LIMIT = 5
MONTHLY_RESET_DAYS = 30


# ── Reads ────────────────────────────────────────────────────────────

def get_subscription(organization):
    """Return the org's subscription (with lazy expiry check), or None.
    Always queries the DB to avoid Django's OneToOneField cache."""
    try:
        sub = OrganizationSubscription.objects.select_related("plan").get(
            organization=organization
        )
        sub.check_expiry()
        return sub
    except OrganizationSubscription.DoesNotExist:
        return None


def is_premium(organization):
    """True if the org has a valid, unexpired premium subscription."""
    sub = get_subscription(organization)
    return sub is not None and sub.is_premium_valid


def get_active_subscription(organization):
    """Return the active subscription, or None."""
    sub = get_subscription(organization)
    if sub and sub.is_active:
        return sub
    return None


# ── Usage & Limits ───────────────────────────────────────────────────

def _get_or_create_usage(organization):
    """Get or create the Usage record for an org."""
    usage, _ = Usage.objects.get_or_create(organization=organization)
    return usage


def reset_monthly_usage_if_needed(organization):
    """
    If 30+ days have passed since last_reset_date, reset uploads_used to 0.
    Called before every upload check — no cron needed.
    """
    usage = _get_or_create_usage(organization)
    today = date.today()
    days_since_reset = (today - usage.last_reset_date).days
    if days_since_reset >= MONTHLY_RESET_DAYS:
        usage.uploads_used = 0
        usage.last_reset_date = today
        usage.save(update_fields=["uploads_used", "last_reset_date"])
    return usage


def can_upload(organization):
    """
    Check if the org can upload a new match video.
    Premium: always True.
    Free: True if uploads_used < upload_limit.
    Returns (allowed: bool, reason: str or None, usage_info: dict).
    """
    sub = get_subscription(organization)
    plan = sub.plan if sub else None
    premium = sub is not None and sub.is_premium_valid

    if premium:
        return True, None, {"uploads_used": None, "upload_limit": None, "is_premium": True}

    # Free plan: check usage
    usage = reset_monthly_usage_if_needed(organization)
    limit = plan.upload_limit if plan and plan.upload_limit else FREE_UPLOAD_LIMIT

    if usage.uploads_used >= limit:
        next_reset = usage.last_reset_date + timedelta(days=MONTHLY_RESET_DAYS)
        reset_str = next_reset.strftime("%B %d, %Y")
        return (
            False,
            f"Your free {limit} uploads have been used. Your uploads will reset on {reset_str}. Upgrade to Premium for unlimited uploads.",
            {
                "uploads_used": usage.uploads_used,
                "upload_limit": limit,
                "reset_date": next_reset.isoformat(),
                "is_premium": False,
            },
        )

    return (
        True,
        None,
        {"uploads_used": usage.uploads_used, "upload_limit": limit, "is_premium": False},
    )


def increment_usage(organization):
    """Increment the upload counter after a successful upload."""
    usage = _get_or_create_usage(organization)
    usage.uploads_used += 1
    usage.save(update_fields=["uploads_used"])
    return usage


def get_usage_info(organization):
    """Return usage stats for display."""
    sub = get_subscription(organization)
    plan = sub.plan if sub else None
    premium = sub is not None and sub.is_premium_valid

    if premium:
        return {
            "uploads_used": None,
            "upload_limit": None,
            "reset_date": None,
            "is_premium": True,
        }

    usage = reset_monthly_usage_if_needed(organization)
    limit = plan.upload_limit if plan and plan.upload_limit else FREE_UPLOAD_LIMIT
    next_reset = usage.last_reset_date + timedelta(days=MONTHLY_RESET_DAYS)

    return {
        "uploads_used": usage.uploads_used,
        "upload_limit": limit,
        "reset_date": next_reset.isoformat(),
        "is_premium": False,
    }


# ── Feature Gating ──────────────────────────────────────────────────

def can_use_foul_detection(organization):
    """SlowFast foul detection is premium-only."""
    return is_premium(organization)


def can_use_advanced_analytics(organization):
    """Advanced analytics is premium-only."""
    return is_premium(organization)


def has_feature(organization, feature_codename):
    """Check whether an org's current plan includes a given feature."""
    sub = get_subscription(organization)
    if sub is None or not sub.is_active:
        return False
    return sub.plan.features.filter(feature__codename=feature_codename).exists()


def get_plan_features(organization):
    """Return the set of feature codenames for the org's current plan."""
    sub = get_subscription(organization)
    if sub is None or not sub.is_active:
        return set()
    return set(sub.plan.features.values_list("feature__codename", flat=True))


def expire_subscription_if_needed(organization):
    """Explicit lazy-expiry check. Returns True if subscription was expired."""
    sub = get_subscription(organization)  # already calls check_expiry()
    if sub is None:
        return False
    return sub.status == OrganizationSubscription.Status.EXPIRED


# ── Mutations ────────────────────────────────────────────────────────

def activate_premium(organization, performed_by=None, notes="", duration_days=None):
    """
    Activate or extend premium for an organization.
    - If already on active premium, extends from current expiry.
    - Otherwise starts from now.
    Returns the updated subscription.
    """
    duration = duration_days or PREMIUM_DURATION_DAYS
    premium_plan = Plan.objects.filter(name="premium", is_active=True).first()
    if not premium_plan:
        raise ValueError("Premium plan is not available.")

    now = timezone.now()

    with transaction.atomic():
        sub, created = OrganizationSubscription.objects.get_or_create(
            organization=organization,
            defaults={
                "plan": premium_plan,
                "status": OrganizationSubscription.Status.ACTIVE,
                "expires_at": now + timedelta(days=duration),
            },
        )

        if not created:
            old_plan_name = sub.plan.display_name
            # Extension: if currently active premium and not expired, extend from expires_at
            if (
                sub.plan.name == "premium"
                and sub.status == OrganizationSubscription.Status.ACTIVE
                and sub.expires_at
                and sub.expires_at > now
            ):
                sub.expires_at = sub.expires_at + timedelta(days=duration)
            else:
                sub.expires_at = now + timedelta(days=duration)

            sub.plan = premium_plan
            sub.status = OrganizationSubscription.Status.ACTIVE
            sub.save()
        else:
            old_plan_name = "None"

        SubscriptionHistory.objects.create(
            organization=organization,
            plan=premium_plan,
            action="activated_premium",
            changed_by=performed_by,
            notes=notes or f"Premium activated. Expires: {sub.expires_at.strftime('%Y-%m-%d')}",
        )

    return sub


def downgrade_to_free(organization, performed_by=None, notes=""):
    """Downgrade an organization to the free plan immediately."""
    free_plan = Plan.objects.filter(name="free", is_active=True).first()
    if not free_plan:
        raise ValueError("Free plan is not available.")

    with transaction.atomic():
        sub, created = OrganizationSubscription.objects.get_or_create(
            organization=organization,
            defaults={
                "plan": free_plan,
                "status": OrganizationSubscription.Status.ACTIVE,
            },
        )

        if not created:
            old_plan_name = sub.plan.display_name
            sub.plan = free_plan
            sub.status = OrganizationSubscription.Status.ACTIVE
            sub.expires_at = None
            sub.save()
        else:
            old_plan_name = "None"

        SubscriptionHistory.objects.create(
            organization=organization,
            plan=free_plan,
            action="downgraded_to_free",
            changed_by=performed_by,
            notes=notes or f"Downgraded from {old_plan_name} to Free.",
        )

    return sub


def expire_subscription(organization, performed_by=None, notes=""):
    """Mark a subscription as expired and revert to free plan."""
    free_plan = Plan.objects.filter(name="free", is_active=True).first()
    sub = get_subscription(organization)
    if sub is None:
        return None

    with transaction.atomic():
        old_plan_name = sub.plan.display_name
        if free_plan:
            sub.plan = free_plan
        sub.status = OrganizationSubscription.Status.EXPIRED
        sub.save(update_fields=["plan", "status", "updated_at"])

        SubscriptionHistory.objects.create(
            organization=organization,
            plan=sub.plan,
            action="expired",
            changed_by=performed_by,
            notes=notes or f"Subscription expired. Was: {old_plan_name}.",
        )

    return sub


def renew_premium(organization, performed_by=None, notes="", duration_days=None):
    """Renew premium — alias for activate_premium (handles extension logic)."""
    return activate_premium(
        organization,
        performed_by=performed_by,
        notes=notes or "Premium renewed.",
        duration_days=duration_days,
    )


def reconcile_expired_subscriptions():
    """
    Batch reconciliation: find all premium subscriptions past their expiry
    and downgrade them. Returns count of reconciled subscriptions.
    """
    now = timezone.now()
    expired_subs = OrganizationSubscription.objects.filter(
        plan__name="premium",
        status=OrganizationSubscription.Status.ACTIVE,
        expires_at__isnull=False,
        expires_at__lt=now,
    )

    count = 0
    free_plan = Plan.objects.filter(name="free", is_active=True).first()
    if not free_plan:
        return 0

    for sub in expired_subs:
        old_plan = sub.plan.display_name
        sub.plan = free_plan
        sub.status = OrganizationSubscription.Status.EXPIRED
        sub.save(update_fields=["plan", "status", "updated_at"])

        SubscriptionHistory.objects.create(
            organization=sub.organization,
            plan=free_plan,
            action="auto_expired",
            notes=f"Batch reconciliation. Was: {old_plan}. Expired at: {sub.expires_at}",
        )
        count += 1

    return count
