"""
Data migration: fix subscription expiry dates corrupted by double-processing bug.

For each premium subscription, finds the LAST completed payment after the most
recent downgrade. That payment should give exactly 1 year.  Corrects expires_at
accordingly.

Also marks all completed payments as applied_to_subscription=True to prevent
re-processing under the new idempotency guard.
"""
from datetime import timedelta

from django.db import migrations


PREMIUM_DURATION_DAYS = 365


def fix_subscription_expiry(apps, schema_editor):
    PaymentRecord = apps.get_model("subscriptions", "PaymentRecord")
    OrganizationSubscription = apps.get_model("subscriptions", "OrganizationSubscription")
    SubscriptionHistory = apps.get_model("subscriptions", "SubscriptionHistory")

    # Mark ALL completed payments as applied (idempotency backfill)
    PaymentRecord.objects.filter(status="completed").update(applied_to_subscription=True)

    for sub in OrganizationSubscription.objects.filter(plan__name="premium"):
        org = sub.organization

        # Find the most recent downgrade to free (if any)
        last_downgrade = (
            SubscriptionHistory.objects.filter(
                organization=org,
                plan__name="free",
                action="downgraded",
            )
            .order_by("-created_at")
            .first()
        )

        # Count completed payments AFTER that downgrade
        payment_qs = PaymentRecord.objects.filter(
            organization=org,
            status="completed",
        )
        if last_downgrade:
            payment_qs = payment_qs.filter(created_at__gt=last_downgrade.created_at)

        payments = list(payment_qs.order_by("created_at"))
        if not payments:
            continue

        # Recalculate correct expiry: each payment adds 1 year, chained
        expiry = None
        for p in payments:
            if expiry and expiry > p.created_at:
                # Renewal while still active → extend from existing expiry
                expiry = expiry + timedelta(days=PREMIUM_DURATION_DAYS)
            else:
                # Fresh start → 1 year from payment date
                expiry = p.created_at + timedelta(days=PREMIUM_DURATION_DAYS)

        if expiry and sub.expires_at != expiry:
            sub.expires_at = expiry
            sub.save(update_fields=["expires_at", "updated_at"])


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("subscriptions", "0005_add_applied_to_subscription"),
    ]

    operations = [
        migrations.RunPython(fix_subscription_expiry, noop),
    ]
