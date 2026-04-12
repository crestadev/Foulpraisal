"""
Live Mode models — session, incident, and trigger log.
"""
from django.conf import settings
from django.db import models


class LiveSession(models.Model):
    """A live capture session belonging to an organization."""

    class Status(models.TextChoices):
        CREATED = "created"
        RUNNING = "running"
        STREAM_READY = "stream_ready"
        STOPPING = "stopping"
        STOPPED = "stopped"
        FAILED = "failed"

    class SourceType(models.TextChoices):
        SCREEN = "screen", "Screen Share"
        CAMERA = "camera", "Camera / Webcam"
        VIRTUAL_CAMERA = "virtual_camera", "Virtual Camera (OBS / vMix)"
        FILE_LIVE = "file_live", "File Playback (Simulated Live)"
        RTSP = "rtsp", "RTSP Stream"

    class SourceStatus(models.TextChoices):
        INACTIVE = "inactive", "Inactive"
        CONNECTING = "connecting", "Connecting"
        ACTIVE = "active", "Active"
        DEGRADED = "degraded", "Degraded"
        RECONNECTING = "reconnecting", "Reconnecting"
        FAILED = "failed", "Failed"

    class Visibility(models.TextChoices):
        PRIVATE = "private", "Private"
        ORG_ONLY = "org_only", "Organization Only"
        PUBLIC = "public", "Public"

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="live_sessions",
    )
    match = models.OneToOneField(
        "matches.Match",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="live_session_obj",
        help_text="Parent match record created when the session starts.",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="live_sessions",
    )
    name = models.CharField(max_length=200, blank=True, help_text="Session/match name.")
    home_team = models.ForeignKey(
        "matches.Team",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="live_sessions_home",
        help_text="Home team for this live session.",
    )
    away_team = models.ForeignKey(
        "matches.Team",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="live_sessions_away",
        help_text="Away team for this live session.",
    )
    source_type = models.CharField(
        max_length=30,
        choices=SourceType.choices,
        default=SourceType.SCREEN,
    )
    source_label = models.CharField(max_length=200, blank=True)
    source_config = models.JSONField(
        default=dict,
        blank=True,
        help_text="Source-specific configuration (e.g. RTSP URL, device ID, file path).",
    )
    source_status = models.CharField(
        max_length=20,
        choices=SourceStatus.choices,
        default=SourceStatus.INACTIVE,
    )
    source_status_message = models.CharField(
        max_length=300, blank=True,
        help_text="Human-readable source status detail.",
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.CREATED
    )
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    full_recording_file = models.FileField(
        upload_to="live_sessions/", null=True, blank=True
    )
    full_recording_duration_seconds = models.FloatField(null=True, blank=True)
    recording_metadata = models.JSONField(default=dict, blank=True)
    last_heartbeat_at = models.DateTimeField(
        null=True, blank=True,
        help_text="Last time the operator's client sent a heartbeat.",
    )
    last_segment_at = models.DateTimeField(
        null=True, blank=True,
        help_text="Last time a media segment was received from the operator.",
    )
    is_public = models.BooleanField(
        default=False,
        help_text="Legacy. Use visibility instead.",
    )
    visibility = models.CharField(
        max_length=20,
        choices=Visibility.choices,
        default=Visibility.PRIVATE,
        help_text="Controls who can see this live session: private, org_only, public.",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"LiveSession {self.pk} ({self.status})"


class LiveIncident(models.Model):
    """An incident captured during a live session."""

    class Status(models.TextChoices):
        CAPTURED = "captured"
        UPLOADING = "uploading"
        ASSEMBLING_CLIP = "assembling_clip"
        TRANSCODING = "transcoding"
        RUNNING_INFERENCE = "running_inference"
        FINALIZING = "finalizing"
        READY_FOR_REVIEW = "ready_for_review"
        REVIEWED = "reviewed"
        DISMISSED = "dismissed"
        FAILED = "failed"

    class Decision(models.TextChoices):
        PENDING = "pending"
        FOUL = "foul"
        NO_FOUL = "no_foul"
        DISMISSED = "dismissed"

    live_session = models.ForeignKey(
        LiveSession, on_delete=models.CASCADE, related_name="incidents"
    )
    incident_timestamp = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Wall-clock time when the trigger was pressed.",
    )
    offset_seconds = models.FloatField(
        null=True,
        blank=True,
        help_text="Seconds from session start to trigger.",
    )
    pre_trigger_seconds = models.FloatField(default=8)
    post_trigger_seconds = models.FloatField(default=2)
    trigger_type = models.CharField(max_length=30, default="manual")
    trigger_reason = models.CharField(max_length=200, blank=True)
    trim_start_offset = models.FloatField(
        null=True, blank=True,
        help_text="Trim start offset in seconds from context start (manual_trim only).",
    )
    trim_end_offset = models.FloatField(
        null=True, blank=True,
        help_text="Trim end offset in seconds from context start (manual_trim only).",
    )
    clip_file = models.FileField(
        upload_to="live_sessions/incidents/", null=True, blank=True
    )
    clip_processing_mode = models.CharField(max_length=30, blank=True)
    intended_clip_duration_seconds = models.FloatField(null=True, blank=True)
    actual_clip_duration_seconds = models.FloatField(null=True, blank=True)
    ai_score = models.FloatField(null=True, blank=True)
    ai_label = models.CharField(max_length=30, blank=True)
    ai_anchor_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Review anchor point within the incident clip (seconds).",
    )
    ai_explanation_type = models.CharField(
        max_length=30, blank=True, default="clip_level",
        help_text="Type of AI evidence: clip_level, temporal, spatial.",
    )
    ai_metadata = models.JSONField(
        default=dict, blank=True,
        help_text="Raw AI output: logit, threshold, num_views, etc.",
    )
    status = models.CharField(
        max_length=30,
        choices=Status.choices,
        default=Status.CAPTURED,
    )
    final_decision = models.CharField(
        max_length=20,
        choices=Decision.choices,
        default=Decision.PENDING,
    )
    review_note = models.TextField(blank=True)
    processing_stage = models.CharField(max_length=50, blank=True)
    progress_percent = models.PositiveSmallIntegerField(default=0)
    processing_error = models.TextField(blank=True)
    processing_warning = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"LiveIncident {self.pk} ({self.status})"


class LiveTriggerLog(models.Model):
    """Raw trigger data for audit trail."""
    live_incident = models.ForeignKey(
        LiveIncident, on_delete=models.CASCADE, related_name="trigger_logs"
    )
    raw_trigger_data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"TriggerLog for Incident {self.live_incident_id}"


class LiveMatchEvent(models.Model):
    """A match-level event (goal, card, substitution, phase marker) logged during a live session."""

    class EventType(models.TextChoices):
        GOAL = "goal", "Goal"
        YELLOW_CARD = "yellow_card", "Yellow Card"
        RED_CARD = "red_card", "Red Card"
        SUBSTITUTION = "substitution", "Substitution"
        KICK_OFF = "kick_off", "Kick Off"
        HALF_TIME = "half_time", "Half Time"
        FULL_TIME = "full_time", "Full Time"
        PENALTY = "penalty", "Penalty"
        CORNER = "corner", "Corner"
        FREE_KICK = "free_kick", "Free Kick"
        OFFSIDE = "offside", "Offside"
        INJURY = "injury", "Injury / Stoppage"
        VAR_CHECK = "var_check", "VAR Check"
        RESUME_PLAY = "resume_play", "Resume Play"
        FOUL_REVIEW = "foul_review", "Foul Review"

    class Source(models.TextChoices):
        MANUAL = "manual", "Manual"
        SYSTEM = "system", "System"

    live_session = models.ForeignKey(
        LiveSession, on_delete=models.CASCADE, related_name="match_events",
    )
    event_type = models.CharField(max_length=30, choices=EventType.choices)
    event_timestamp = models.DateTimeField(
        help_text="Wall-clock time when the event occurred.",
    )
    offset_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Seconds from session start to this event.",
    )
    team = models.ForeignKey(
        "matches.Team",
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="live_match_events",
        help_text="Team associated with this event (if applicable).",
    )
    primary_player_name = models.CharField(
        max_length=120, blank=True,
        help_text="e.g. goal scorer, booked player, player going off.",
    )
    secondary_player_name = models.CharField(
        max_length=120, blank=True,
        help_text="e.g. substitute coming on, assist provider.",
    )
    note = models.TextField(blank=True)
    incident = models.ForeignKey(
        "LiveIncident",
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="match_events",
        help_text="Linked incident (auto-created when reviewer marks foul).",
    )
    source = models.CharField(
        max_length=20, choices=Source.choices, default=Source.MANUAL,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="live_match_events",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["event_timestamp"]

    def __str__(self):
        return f"{self.get_event_type_display()} @ {self.offset_seconds}s"
