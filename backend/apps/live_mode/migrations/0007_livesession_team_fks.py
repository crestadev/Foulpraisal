"""
Add home_team and away_team foreign keys to LiveSession.
"""
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("matches", "0001_initial"),
        ("live_mode", "0006_multi_source_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="livesession",
            name="home_team",
            field=models.ForeignKey(
                blank=True,
                help_text="Home team for this live session.",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="live_sessions_home",
                to="matches.team",
            ),
        ),
        migrations.AddField(
            model_name="livesession",
            name="away_team",
            field=models.ForeignKey(
                blank=True,
                help_text="Away team for this live session.",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="live_sessions_away",
                to="matches.team",
            ),
        ),
    ]
