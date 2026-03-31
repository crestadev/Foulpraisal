"""
Add visibility field to LiveSession, replacing is_public boolean.
Data migration: is_public=True → visibility='org_only', is_public=False → visibility='private'.
"""
from django.db import migrations, models


def migrate_is_public_to_visibility(apps, schema_editor):
    LiveSession = apps.get_model("live_mode", "LiveSession")
    LiveSession.objects.filter(is_public=True).update(visibility="org_only")
    LiveSession.objects.filter(is_public=False).update(visibility="private")


class Migration(migrations.Migration):

    dependencies = [
        ("live_mode", "0012_add_is_public_to_livesession"),
    ]

    operations = [
        migrations.AddField(
            model_name="livesession",
            name="visibility",
            field=models.CharField(
                choices=[
                    ("private", "Private"),
                    ("org_only", "Organization Only"),
                    ("public", "Public"),
                ],
                default="private",
                help_text="Controls who can see this live session: private, org_only, public.",
                max_length=20,
            ),
        ),
        migrations.RunPython(
            migrate_is_public_to_visibility,
            migrations.RunPython.noop,
        ),
    ]
