"""
Update Match visibility:
- Remove 'private' from choices (migrate existing private → org_only).
- Add post-live publication tracking fields.
"""
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def migrate_private_to_org_only(apps, schema_editor):
    Match = apps.get_model("matches", "Match")
    Match.objects.filter(visibility="private").update(visibility="org_only")


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("matches", "0007_add_scheduled_kickoff_video_public"),
    ]

    operations = [
        # Migrate existing private matches before narrowing choices
        migrations.RunPython(
            migrate_private_to_org_only,
            migrations.RunPython.noop,
        ),
        migrations.AlterField(
            model_name="match",
            name="visibility",
            field=models.CharField(
                choices=[
                    ("org_only", "Organization Only"),
                    ("public", "Public"),
                ],
                default="org_only",
                help_text="Controls who can see this match: org_only, public.",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="was_live_public",
            field=models.BooleanField(
                default=False,
                help_text="Whether the originating live session had public visibility.",
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="public_publish_confirmed_at",
            field=models.DateTimeField(
                blank=True,
                null=True,
                help_text="When an admin confirmed publishing this match to public after live ended.",
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="public_publish_confirmed_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="published_matches",
                to=settings.AUTH_USER_MODEL,
                help_text="Who confirmed public publication after the live session.",
            ),
        ),
        migrations.AddField(
            model_name="match",
            name="publish_after_live_prompt_shown",
            field=models.BooleanField(
                default=False,
                help_text="Whether the post-live publication prompt has been shown/handled.",
            ),
        ),
    ]
