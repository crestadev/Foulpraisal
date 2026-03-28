"""End-to-end test for the refactored subscription system."""
import os, sys, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')
sys.path.insert(0, os.path.dirname(__file__))
django.setup()

from apps.subscriptions.services.subscription_service import (
    get_subscription, get_active_subscription, is_premium,
    can_upload, increment_usage, reset_monthly_usage_if_needed,
    get_usage_info,
    can_use_foul_detection, can_use_advanced_analytics,
    activate_premium, downgrade_to_free, expire_subscription_if_needed,
    reconcile_expired_subscriptions,
)
from apps.subscriptions.models import OrganizationSubscription, Plan, Usage
from apps.organizations.models import Organization
from django.contrib.auth import get_user_model

User = get_user_model()

print("=" * 60)
print("SUBSCRIPTION SYSTEM — E2E TEST")
print("=" * 60)

orgs = Organization.objects.all()
print(f"\nOrganizations: {orgs.count()}")

for org in orgs:
    sub = get_subscription(org)
    print(f"\n--- {org.name} ---")
    if sub:
        print(f"  Plan: {sub.plan.name}, Status: {sub.status}")
        print(f"  Premium: {is_premium(org)}")
        print(f"  Expires: {sub.expires_at}")
    else:
        print("  No subscription")

    # Usage info
    info = get_usage_info(org)
    print(f"  Usage: {info}")

    # Upload check
    allowed, reason, u_info = can_upload(org)
    print(f"  Can upload: {allowed} (reason: {reason})")

    # Feature gates
    print(f"  Foul Detection: {can_use_foul_detection(org)}")
    print(f"  Advanced Analytics: {can_use_advanced_analytics(org)}")

# Test lifecycle: downgrade and re-activate
if orgs.exists():
    org = orgs.first()
    user = User.objects.first()
    sub = get_subscription(org)
    print(f"\n{'='*60}")
    print(f"LIFECYCLE TEST: {org.name} (current: {sub.plan.name if sub else 'none'})")

    if sub and sub.plan.name == "premium":
        # Downgrade
        downgrade_to_free(org, performed_by=user, notes="E2E test")
        print(f"  After downgrade: premium={is_premium(org)}")
        allowed, reason, _ = can_upload(org)
        print(f"  Can upload: {allowed}")

        # Increment usage to test limit
        for i in range(6):
            increment_usage(org)
        allowed, reason, u = can_upload(org)
        print(f"  After 6 uploads: allowed={allowed}, reason={reason}")
        print(f"  Usage: {u}")

        # Re-activate
        activate_premium(org, performed_by=user, notes="E2E test rollback")
        print(f"  After re-activate: premium={is_premium(org)}")
        allowed, reason, _ = can_upload(org)
        print(f"  Can upload: {allowed}")

        # Reset usage to 0
        usage = Usage.objects.get(organization=org)
        usage.uploads_used = 0
        usage.save()

    # Test reconcile
    count = reconcile_expired_subscriptions()
    print(f"\n  Reconciled expired: {count}")

print(f"\n{'='*60}")
print("ALL TESTS COMPLETE")
print("=" * 60)
