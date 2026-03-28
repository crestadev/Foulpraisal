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
        STOPPING = "stopping"
        STOPPED = "stopped"
        FAILED = "failed"

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="live_sessions",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="live_sessions",
    )
    name = models.CharField(max_length=200, blank=True, help_text="Session/match name.")
    source_type = models.CharField(max_length=30, default="screen")
    source_label = models.CharField(max_length=200, blank=True)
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
