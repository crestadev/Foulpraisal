"""Remove fabricated plan features that never had real backend support."""

from django.db import migrations

STALE_CODENAMES = ["report_export", "referee_assignment", "extended_storage"]


def remove_stale_features(apps, schema_editor):
    PlanFeature = apps.get_model("subscriptions", "PlanFeature")
    PlanFeatureMapping = apps.get_model("subscriptions", "PlanFeatureMapping")

    stale_features = PlanFeature.objects.filter(codename__in=STALE_CODENAMES)
    PlanFeatureMapping.objects.filter(feature__in=stale_features).delete()
    stale_features.delete()


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("subscriptions", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(remove_stale_features, noop),
    ]
