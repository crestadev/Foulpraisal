"""
Central subscription service layer.
All subscription business logic lives here — views call these functions.
"""
from datetime import timedelta, date

from django.db import transaction
from django.utils import timezone

import uuid

from apps.subscriptions.models import (
    Plan,
    OrganizationSubscription,
    PaymentRecord,
    SubscriptionHistory,
    Usage,
)

PREMIUM_DURATION_DAYS = 365
TESTING_MODE = False  # Set to True for 1-minute testing durations
TESTING_DURATION = timedelta(minutes=1)
FREE_UPLOAD_LIMIT = 5
FREE_ANALYSIS_LIMIT = 5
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
        usage.analysis_runs_used = 0
        usage.last_reset_date = today
        usage.save(update_fields=["uploads_used", "analysis_runs_used", "last_reset_date"])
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


def can_run_analysis(organization):
    """
    Check if the org can start/re-run an analysis job.
    Premium: always True.
    Free: True if analysis_runs_used < analysis_limit.
    Returns (allowed: bool, reason: str or None, usage_info: dict).
    """
    sub = get_subscription(organization)
    plan = sub.plan if sub else None
    premium = sub is not None and sub.is_premium_valid

    if premium:
        return True, None, {"analysis_runs_used": None, "analysis_limit": None, "is_premium": True}

    usage = reset_monthly_usage_if_needed(organization)
    limit = plan.analysis_limit if plan and plan.analysis_limit else FREE_ANALYSIS_LIMIT

    if usage.analysis_runs_used >= limit:
        next_reset = usage.last_reset_date + timedelta(days=MONTHLY_RESET_DAYS)
        reset_str = next_reset.strftime("%B %d, %Y")
        return (
            False,
            f"Your free {limit} analysis runs have been used this month. Resets on {reset_str}. Upgrade to Premium for unlimited analysis.",
            {
                "analysis_runs_used": usage.analysis_runs_used,
                "analysis_limit": limit,
                "reset_date": next_reset.isoformat(),
                "is_premium": False,
            },
        )

    return (
        True,
        None,
        {
            "analysis_runs_used": usage.analysis_runs_used,
            "analysis_limit": limit,
            "is_premium": False,
        },
    )


def increment_analysis_usage(organization):
    """Increment the analysis run counter after a successful start."""
    usage = _get_or_create_usage(organization)
    usage.analysis_runs_used += 1
    usage.save(update_fields=["analysis_runs_used"])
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
            "analysis_runs_used": None,
            "analysis_limit": None,
            "reset_date": None,
            "is_premium": True,
        }

    usage = reset_monthly_usage_if_needed(organization)
    limit = plan.upload_limit if plan and plan.upload_limit else FREE_UPLOAD_LIMIT
    analysis_lim = plan.analysis_limit if plan and plan.analysis_limit else FREE_ANALYSIS_LIMIT
    next_reset = usage.last_reset_date + timedelta(days=MONTHLY_RESET_DAYS)

    return {
        "uploads_used": usage.uploads_used,
        "upload_limit": limit,
        "analysis_runs_used": usage.analysis_runs_used,
        "analysis_limit": analysis_lim,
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
                "expires_at": now + (TESTING_DURATION if TESTING_MODE else timedelta(days=duration)),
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
                sub.expires_at = sub.expires_at + (TESTING_DURATION if TESTING_MODE else timedelta(days=duration))
            else:
                sub.expires_at = now + (TESTING_DURATION if TESTING_MODE else timedelta(days=duration))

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

        # Reset usage counters so free-plan limits start fresh
        usage = _get_or_create_usage(organization)
        usage.uploads_used = 0
        usage.analysis_runs_used = 0
        usage.last_reset_date = date.today()
        usage.save(update_fields=["uploads_used", "analysis_runs_used", "last_reset_date"])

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

        # Reset usage counters so free-plan limits start fresh
        usage = _get_or_create_usage(organization)
        usage.uploads_used = 0
        usage.analysis_runs_used = 0
        usage.last_reset_date = date.today()
        usage.save(update_fields=["uploads_used", "analysis_runs_used", "last_reset_date"])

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
        sub.renewal_grace_until = None
        sub.save(update_fields=["plan", "status", "renewal_grace_until", "updated_at"])

        SubscriptionHistory.objects.create(
            organization=sub.organization,
            plan=free_plan,
            action="auto_expired",
            notes=f"Batch reconciliation. Was: {old_plan}. Expired at: {sub.expires_at}",
        )
        count += 1

    # Also reconcile pending_renewal subs whose grace period has expired
    grace_expired_subs = OrganizationSubscription.objects.filter(
        plan__name="premium",
        status=OrganizationSubscription.Status.PENDING_RENEWAL,
        renewal_grace_until__isnull=False,
        renewal_grace_until__lt=now,
    )
    for sub in grace_expired_subs:
        old_plan = sub.plan.display_name
        sub.plan = free_plan
        sub.status = OrganizationSubscription.Status.EXPIRED
        sub.renewal_grace_until = None
        sub.save(update_fields=["plan", "status", "renewal_grace_until", "updated_at"])

        SubscriptionHistory.objects.create(
            organization=sub.organization,
            plan=free_plan,
            action="grace_expired",
            notes=f"Batch reconciliation. Grace period expired without payment. Was: {old_plan}.",
        )
        count += 1

    return count


def send_renewal_payment_email(subscription):
    """
    Send a Khalti payment link email to the org admin when subscription enters
    the renewal grace period. Called from OrganizationSubscription.check_expiry().
    """
    import logging
    logger = logging.getLogger(__name__)

    org = subscription.organization

    try:
        from apps.subscriptions.services.notification_service import send_renewal_payment_link_email
        send_renewal_payment_link_email(
            organization=org,
            subscription=subscription,
        )
        logger.info("Renewal payment link email sent for org=%s", org.name)
    except Exception as exc:
        logger.error("Failed to send renewal payment email for org=%s: %s", org.name, exc)


def complete_renewal_payment(subscription):
    """
    Called after a successful Khalti payment for a renewal.
    Clears the grace period and re-activates the subscription.
    """
    now = timezone.now()
    renewal_period = TESTING_DURATION if TESTING_MODE else timedelta(days=subscription.plan.duration_days or PREMIUM_DURATION_DAYS)
    subscription.status = OrganizationSubscription.Status.ACTIVE
    subscription.expires_at = now + renewal_period
    subscription.renewal_grace_until = None
    subscription.save(update_fields=["status", "expires_at", "renewal_grace_until", "updated_at"])

    SubscriptionHistory.objects.create(
        organization=subscription.organization,
        plan=subscription.plan,
        action="renewed_via_payment",
        notes=f"Renewed via Khalti payment. New expiry: {subscription.expires_at.strftime('%Y-%m-%d')}.",
    )
