from django.conf import settings
from django.db import models


def match_video_path(instance, filename):
    """Upload to media/match_videos/<match_id>/<filename>."""
    return f"match_videos/{instance.pk or 'tmp'}/{filename}"


def team_logo_path(instance, filename):
    """Upload to media/team_logos/<team_id>/logo.<ext>."""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "png"
    return f"team_logos/{instance.pk}/logo.{ext}"


# ─── Global Team & Roster ────────────────────────────────────────────


class Team(models.Model):
    """A reusable team entity, scoped to an organization."""

    name = models.CharField(max_length=120)
    short_name = models.CharField(max_length=30, blank=True, default="")
    color = models.CharField(
        max_length=7, blank=True, default="#3b82f6",
        help_text="Hex colour, e.g. #3b82f6",
    )
    logo = models.ImageField(
        upload_to=team_logo_path, blank=True, null=True,
        help_text="Optional team logo image.",
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="teams",
        null=True,
        blank=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="teams",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class RosterPlayer(models.Model):
    """A player in a team's roster."""

    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="roster_players",
    )
    name = models.CharField(max_length=120)
    jersey_number = models.CharField(max_length=10, blank=True, default="")

    class Meta:
        ordering = ["name"]
        unique_together = ("team", "name")

    def __str__(self):
        tag = f" #{self.jersey_number}" if self.jersey_number else ""
        return f"{self.name}{tag} ({self.team.name})"


# ─── Match ───────────────────────────────────────────────────────────


class Match(models.Model):
    """A football/futsal match uploaded by a user."""

    class Status(models.TextChoices):
        UPLOADED = "uploaded", "Uploaded"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    video = models.FileField(upload_to="match_videos/", blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.UPLOADED,
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="matches",
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="matches",
        null=True,
        blank=True,
    )

    # Post-analysis team naming
    team_1_name = models.CharField(max_length=100, blank=True, default="")
    team_2_name = models.CharField(max_length=100, blank=True, default="")

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "matches"

    def __str__(self):
        return f"{self.title} ({self.get_status_display()})"


class PlayerLabel(models.Model):
    """Post-analysis player name assignment for a tracked player."""

    match = models.ForeignKey(
        Match,
        on_delete=models.CASCADE,
        related_name="player_labels",
    )
    track_id = models.CharField(max_length=20)
    name = models.CharField(max_length=100, blank=True, default="")
    jersey_number = models.CharField(max_length=10, blank=True, default="")
    team = models.PositiveSmallIntegerField(default=0)

    class Meta:
        unique_together = ("match", "track_id")
        ordering = ["team", "track_id"]

    def __str__(self):
        return f"Player {self.track_id} → {self.name or '(unnamed)'} (Match #{self.match_id})"


# ─── Match ↔ Team assignment ────────────────────────────────────────


class MatchTeamAssignment(models.Model):
    """Maps a detected team slot (1 or 2) to a global Team for one match."""

    SLOT_CHOICES = [(1, "Team 1"), (2, "Team 2")]

    match = models.ForeignKey(
        Match,
        on_delete=models.CASCADE,
        related_name="team_assignments",
    )
    slot = models.PositiveSmallIntegerField(choices=SLOT_CHOICES)
    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="match_assignments",
    )

    class Meta:
        unique_together = ("match", "slot")

    def __str__(self):
        return f"Match #{self.match_id} slot {self.slot} → {self.team.name}"


class MatchPlayerAssignment(models.Model):
    """Maps a tracked player id to a roster player for one match."""

    match = models.ForeignKey(
        Match,
        on_delete=models.CASCADE,
        related_name="player_assignments",
    )
    track_id = models.CharField(max_length=20)
    roster_player = models.ForeignKey(
        RosterPlayer,
        on_delete=models.CASCADE,
        related_name="match_assignments",
    )

    class Meta:
        unique_together = ("match", "track_id")
        ordering = ["track_id"]

    def __str__(self):
        return f"Match #{self.match_id} track {self.track_id} → {self.roster_player.name}"
