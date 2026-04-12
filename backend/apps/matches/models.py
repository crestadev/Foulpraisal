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
        DRAFT = "draft", "Draft"
        SCHEDULED = "scheduled", "Scheduled"
        UPLOADED = "uploaded", "Uploaded"
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"
        LIVE = "live", "Live"
        ARCHIVED = "archived", "Archived"

    class WorkflowState(models.TextChoices):
        DRAFT = "draft", "Draft"
        SCHEDULED = "scheduled", "Scheduled"
        LIVE = "live", "Live"
        REVIEW = "review", "Review"
        FINALIZED = "finalized", "Finalized"
        PUBLISHED = "published", "Published"
        CANCELLED = "cancelled", "Cancelled"

    class SourceType(models.TextChoices):
        UPLOAD = "upload", "Uploaded"
        LIVE = "live", "Live Source"
        UNDECIDED = "undecided", "Undecided"

    class Visibility(models.TextChoices):
        PRIVATE = "private", "Private"
        ORG_ONLY = "org_only", "Organization Only"
        PUBLIC = "public", "Public"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    video = models.FileField(upload_to="match_videos/", blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    workflow_state = models.CharField(
        max_length=20,
        choices=WorkflowState.choices,
        default=WorkflowState.DRAFT,
        help_text="Lifecycle state: draft → scheduled → live → review → finalized → published.",
    )
    source_type = models.CharField(
        max_length=20,
        choices=SourceType.choices,
        default=SourceType.UNDECIDED,
    )
    planned_source = models.CharField(
        max_length=20,
        choices=SourceType.choices,
        default=SourceType.UNDECIDED,
        help_text="Planned source mode at match creation: upload, live, or undecided.",
    )
    competition = models.CharField(max_length=200, blank=True, default="")
    stage = models.CharField(
        max_length=100, blank=True, default="",
        help_text="E.g. Group Stage, Semi Final, Final.",
    )
    venue = models.CharField(max_length=200, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    visibility = models.CharField(
        max_length=20,
        choices=Visibility.choices,
        default=Visibility.ORG_ONLY,
        help_text="Controls who can see this match: private, org_only, public.",
    )
    is_archived = models.BooleanField(
        default=False,
        help_text="Soft-deleted / archived. Hidden from normal views but preserved.",
    )
    live_session = models.ForeignKey(
        "live_mode.LiveSession",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_matches",
        help_text="The live session this match was created from.",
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

    # Live-import summary fields (populated by import_post_live_to_match)
    imported_from_live_at = models.DateTimeField(null=True, blank=True)
    goals_home = models.PositiveSmallIntegerField(default=0)
    goals_away = models.PositiveSmallIntegerField(default=0)
    yellow_cards_home = models.PositiveSmallIntegerField(default=0)
    yellow_cards_away = models.PositiveSmallIntegerField(default=0)
    red_cards_home = models.PositiveSmallIntegerField(default=0)
    red_cards_away = models.PositiveSmallIntegerField(default=0)
    substitutions_home = models.PositiveSmallIntegerField(default=0)
    substitutions_away = models.PositiveSmallIntegerField(default=0)
    foul_reviewed_count = models.PositiveSmallIntegerField(default=0)
    no_foul_count = models.PositiveSmallIntegerField(default=0)
    pending_incident_count = models.PositiveSmallIntegerField(default=0)

    # Live import sync state
    live_import_status = models.CharField(
        max_length=20, blank=True, default="idle",
        help_text="idle | syncing | completed | failed",
    )
    live_import_started_at = models.DateTimeField(null=True, blank=True)
    live_import_finished_at = models.DateTimeField(null=True, blank=True)
    live_import_error = models.TextField(blank=True, default="")

    # Public scheduling & video publishing
    scheduled_kickoff = models.DateTimeField(
        null=True, blank=True,
        help_text="Scheduled kick-off time. Used for fixtures on the public surface.",
    )
    video_is_public = models.BooleanField(
        default=False,
        help_text="If True, the match video is shown on the public match detail page.",
    )
    ai_annotated_video_is_public = models.BooleanField(
        default=True,
        help_text="If True, the AI-annotated video is shown on the public match detail page.",
    )
    ai_stats_is_public = models.BooleanField(
        default=True,
        help_text="If True, AI stats (player tracking, ball control, foul review) are shown on the public page.",
    )

    # Post-live publication tracking
    was_live_public = models.BooleanField(
        default=False,
        help_text="Whether the originating live session had public visibility.",
    )
    cancelled_at = models.DateTimeField(
        null=True, blank=True,
        help_text="When the match was cancelled. Used for 24h public visibility window.",
    )
    public_publish_confirmed_at = models.DateTimeField(
        null=True, blank=True,
        help_text="When an admin confirmed publishing this match to public after live ended.",
    )
    public_publish_confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="published_matches",
        help_text="Who confirmed public publication after the live session.",
    )
    publish_after_live_prompt_shown = models.BooleanField(
        default=False,
        help_text="Whether the post-live publication prompt has been shown/handled.",
    )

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


class MatchEvent(models.Model):
    """
    Unified match event model — feeds public timelines, match overview,
    live mode, post-live review, foul review, and team stats.
    Events can originate from live sessions or be created manually.
    """

    class EventType(models.TextChoices):
        KICKOFF_FIRST_HALF = "kickoff_first_half", "Kick Off (1st Half)"
        GOAL = "goal", "Goal"
        YELLOW_CARD = "yellow_card", "Yellow Card"
        RED_CARD = "red_card", "Red Card"
        SUBSTITUTION = "substitution", "Substitution"
        HALF_TIME = "half_time", "Half Time"
        KICKOFF_SECOND_HALF = "kickoff_second_half", "Kick Off (2nd Half)"
        FULL_TIME = "full_time", "Full Time"
        FOUL_REVIEW = "foul_review", "Foul Review"
        NOTE = "note", "Note"
        # Legacy alias — kept so old data / live imports still work
        KICK_OFF = "kick_off", "Kick Off"

    # Event types that are system markers (at most one per match)
    SINGLETON_EVENT_TYPES = {
        "kickoff_first_half", "half_time", "kickoff_second_half", "full_time",
        "kick_off",  # legacy
    }

    class Source(models.TextChoices):
        LIVE = "live", "Live Session"
        LIVE_MANUAL = "live_manual", "Live Manual"
        UPLOAD_MANUAL = "upload_manual", "Upload Manual"
        MANUAL = "manual", "Manual Entry"
        AI_GENERATED = "ai_generated", "AI Generated"
        IMPORTED = "imported", "Imported"
        SYSTEM = "system", "System Generated"

    class EventStatus(models.TextChoices):
        DRAFT = "draft", "Draft"
        CONFIRMED = "confirmed", "Confirmed"
        HIDDEN = "hidden", "Hidden"

    match = models.ForeignKey(
        Match,
        on_delete=models.CASCADE,
        related_name="events",
    )
    live_event = models.ForeignKey(
        "live_mode.LiveMatchEvent",
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="match_events",
        help_text="Link to original live event if imported from live session.",
    )
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    event_timestamp = models.DateTimeField(
        null=True, blank=True,
        help_text="Wall-clock time when the event occurred.",
    )
    offset_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Seconds from match start (or video timestamp for uploads).",
    )
    match_minute = models.PositiveSmallIntegerField(
        null=True, blank=True,
        help_text="Display minute for timeline (e.g. 45 for half-time).",
    )
    team = models.ForeignKey(
        Team,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="match_events",
    )
    primary_player_name = models.CharField(max_length=120, blank=True)
    secondary_player_name = models.CharField(max_length=120, blank=True)
    note = models.TextField(blank=True)
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.MANUAL)
    status = models.CharField(
        max_length=20,
        choices=EventStatus.choices,
        default=EventStatus.CONFIRMED,
        help_text="draft = not yet visible; confirmed = public-ready; hidden = soft-deleted.",
    )
    is_public = models.BooleanField(
        default=True,
        help_text="If False, this event is hidden from public match timelines.",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="match_events",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["offset_seconds", "created_at"]

    def __str__(self):
        return f"{self.get_event_type_display()} @ {self.offset_seconds}s — Match #{self.match_id}"


class PublicationRequest(models.Model):
    """Analyst requests org admin to publish a draft match."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    match = models.ForeignKey(
        Match,
        on_delete=models.CASCADE,
        related_name="publication_requests",
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="publication_requests",
    )
    reason = models.TextField(blank=True, default="")
    requested_visibility = models.CharField(
        max_length=20,
        choices=Match.Visibility.choices,
        default=Match.Visibility.PUBLIC,
        help_text="The visibility the requester wants the match changed to.",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="reviewed_publication_requests",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="publication_requests",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Pub request for {self.match.title} by {self.requested_by} ({self.status})"
