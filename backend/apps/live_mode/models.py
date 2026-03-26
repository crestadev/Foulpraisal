"""
Live Mode models — LiveSession, LiveIncident, LiveTriggerLog.
"""
from django.conf import settings
from django.db import models

from .utils.constants import (
    SESSION_STATUS_CHOICES, SESSION_STATUS_CREATED,
    SOURCE_TYPE_CHOICES, SOURCE_SCREEN,
    SOURCE_STATUS_CHOICES, SOURCE_STATUS_IDLE,
    INCIDENT_STATUS_CHOICES, INCIDENT_CAPTURING,
    FINAL_DECISION_CHOICES, DECISION_PENDING,
    TRIGGER_TYPE_CHOICES,
    REVIEW_CONTEXT_CHOICES,
)


class LiveSession(models.Model):
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="live_sessions",
        null=True, blank=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="live_sessions",
    )
    match = models.ForeignKey(
        "matches.Match",
        on_delete=models.SET_NULL,
        related_name="live_sessions",
        null=True, blank=True,
    )
    source_type = models.CharField(
        max_length=20,
        choices=SOURCE_TYPE_CHOICES,
        default=SOURCE_SCREEN,
    )
    source_label = models.CharField(
        max_length=200, blank=True, default="",
        help_text="Human-readable label for the source.",
    )
    source_name = models.CharField(max_length=200, blank=True, default="")
    source_uri = models.CharField(
        max_length=500, blank=True, default="",
        help_text="Device id, file path, or stream identifier.",
    )
    source_status = models.CharField(
        max_length=20,
        choices=SOURCE_STATUS_CHOICES,
        default=SOURCE_STATUS_IDLE,
        help_text="Health/connection state for server-managed sources.",
    )
    source_config = models.JSONField(
        default=dict, blank=True,
        help_text="Source-specific config: device_id, rtsp_url, transport, etc.",
    )
    preview_mode = models.CharField(
        max_length=20, blank=True, default="client",
        help_text="Preview delivery: client (browser) or server (HLS/MJPEG).",
    )
    status = models.CharField(
        max_length=20,
        choices=SESSION_STATUS_CHOICES,
        default=SESSION_STATUS_CREATED,
    )
    config = models.JSONField(
        default=dict, blank=True,
        help_text="Runtime config: pre_buffer_s, post_buffer_s, etc.",
    )
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")

    # Full session recording
    full_match_file = models.CharField(
        max_length=500, blank=True, default="",
        help_text="Relative path under MEDIA_ROOT to the full session recording.",
    )
    full_match_duration_seconds = models.FloatField(null=True, blank=True)
    recording_metadata = models.JSONField(
        default=dict, blank=True,
        help_text="Codec, resolution, segment count, file size, etc.",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"LiveSession #{self.pk} ({self.status})"


class LiveIncident(models.Model):
    session = models.ForeignKey(
        LiveSession,
        on_delete=models.CASCADE,
        related_name="incidents",
    )
    trigger_type = models.CharField(max_length=20, choices=TRIGGER_TYPE_CHOICES)
    source_type = models.CharField(
        max_length=20, choices=SOURCE_TYPE_CHOICES,
        blank=True, default="",
        help_text="Source type at time of trigger.",
    )
    trigger_reason = models.CharField(max_length=255, blank=True, default="")
    incident_timestamp = models.DateTimeField(
        help_text="Wall-clock time of the suspected incident.",
    )
    offset_seconds = models.FloatField(
        default=0,
        help_text="Seconds from session start to incident trigger.",
    )
    pre_trigger_seconds = models.FloatField(
        default=8,
        help_text="Pre-trigger buffer duration used.",
    )
    post_trigger_seconds = models.FloatField(
        default=2,
        help_text="Post-trigger buffer duration used.",
    )
    clip_path = models.CharField(
        max_length=500, blank=True, default="",
        help_text="Relative path under MEDIA_ROOT.",
    )
    actual_clip_duration_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Measured duration of the assembled clip file.",
    )
    intended_clip_duration_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Expected duration based on pre + post trigger window.",
    )
    clip_assembly_mode = models.CharField(
        max_length=20, blank=True, default="",
        help_text="How the clip was built: assembled, fallback_copy, fallback_append.",
    )
    thumbnail_path = models.CharField(max_length=500, blank=True, default="")
    trim_start_offset_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Start offset within session for manual trim clips.",
    )
    trim_end_offset_seconds = models.FloatField(
        null=True, blank=True,
        help_text="End offset within session for manual trim clips.",
    )

    ai_score = models.FloatField(null=True, blank=True)
    ai_label = models.CharField(max_length=20, blank=True, default="")
    ai_anchor_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Seconds into incident clip where AI focus is strongest.",
    )
    ai_explanation_type = models.CharField(
        max_length=30, blank=True, default="clip_level",
        help_text="Type of AI evidence: clip_level, temporal, spatial.",
    )
    ai_metadata = models.JSONField(
        default=dict, blank=True,
        help_text="Extra AI output: logit, threshold, num_views, etc.",
    )
    status = models.CharField(
        max_length=20,
        choices=INCIDENT_STATUS_CHOICES,
        default=INCIDENT_CAPTURING,
    )
    final_decision = models.CharField(
        max_length=10,
        choices=FINAL_DECISION_CHOICES,
        default=DECISION_PENDING,
    )
    review_note = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="live_reviews",
    )
    reviewed_at = models.DateTimeField(
        null=True, blank=True,
        help_text="When the review decision was submitted.",
    )
    review_context = models.CharField(
        max_length=10,
        choices=REVIEW_CONTEXT_CHOICES,
        blank=True, default="",
        help_text="Where the decision was made: live or post_live.",
    )

    # Processing progress
    processing_stage = models.CharField(
        max_length=30, blank=True, default="",
        help_text="Current pipeline stage label (assembling_clip, transcoding, etc.).",
    )
    progress_percent = models.IntegerField(
        default=0,
        help_text="Processing progress 0–100.",
    )
    processing_error = models.TextField(
        blank=True, default="",
        help_text="Stores the real reason if processing failed.",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-incident_timestamp"]

    def __str__(self):
        return f"LiveIncident #{self.pk} ({self.status})"


class LiveTriggerLog(models.Model):
    incident = models.OneToOneField(
        LiveIncident,
        on_delete=models.CASCADE,
        related_name="trigger_log",
    )
    raw_data = models.JSONField(default=dict, blank=True)
    threshold_used = models.FloatField(null=True, blank=True)
    detector_version = models.CharField(max_length=60, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"TriggerLog for Incident #{self.incident_id}"
