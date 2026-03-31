from django.conf import settings
from django.db import models
from apps.matches.models import Match


class AnalysisJob(models.Model):
    """
    Tracks a single AI analysis run for a match.
    Decoupled from Match so multiple analyses per match are possible.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        RUNNING = "running", "Running"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled"

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="analysis_jobs")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="analysis_jobs",
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    progress = models.PositiveSmallIntegerField(default=0)
    step_message = models.CharField(max_length=255, blank=True, default="")
    result_json = models.JSONField(null=True, blank=True)
    result_video = models.FileField(upload_to="analysis_videos/", null=True, blank=True)
    result_video_poster = models.ImageField(upload_to="analysis_videos/", null=True, blank=True)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Analysis #{self.pk} for {self.match} — {self.get_status_display()}"


class PitchCalibration(models.Model):
    """
    Manual per-video pitch calibration.

    Stores 4–8 correspondences between pixel coordinates on a reference
    frame and known real-world pitch coordinates (in metres).
    """

    match = models.OneToOneField(
        Match,
        on_delete=models.CASCADE,
        related_name="pitch_calibration",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
    )

    # Frame index used as the calibration reference
    frame_index = models.PositiveIntegerField(default=0)

    # [[x1,y1], [x2,y2], ...] — pixel coords on the reference frame
    image_points = models.JSONField()

    # [[px1,py1], [px2,py2], ...] — real-world pitch coords in metres
    pitch_points = models.JSONField()

    # Visible pitch region dimensions (metres)
    court_width = models.FloatField(default=68.0)
    court_length = models.FloatField(default=23.32)

    notes = models.TextField(blank=True, default="")
    is_valid = models.BooleanField(default=True)

    # Computed quality metrics (populated on save)
    quality = models.CharField(
        max_length=20, blank=True, default="",
        help_text="excellent / good / weak / invalid",
    )
    avg_error = models.FloatField(null=True, blank=True, help_text="Mean reprojection error (m)")
    max_error = models.FloatField(null=True, blank=True, help_text="Worst reprojection error (m)")
    quality_details = models.JSONField(
        null=True, blank=True,
        help_text="Full quality assessment: per_point errors, warnings, homography, etc.",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "pitch calibration"

    def __str__(self):
        n = len(self.image_points) if self.image_points else 0
        return f"Calibration for {self.match} ({n} points)"


class FoulReviewJob(models.Model):
    """
    Tracks a single foul-review pipeline run for a match.
    Mirrors AnalysisJob pattern but stores foul-specific results.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        RUNNING = "running", "Running"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled"

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="foul_reviews")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="foul_reviews",
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    progress = models.PositiveSmallIntegerField(default=0)
    step_message = models.CharField(max_length=255, blank=True, default="")

    # Granular progress tracking
    stage = models.CharField(max_length=30, blank=True, default="")
    stage_label = models.CharField(max_length=255, blank=True, default="")
    processed_items = models.PositiveIntegerField(default=0)
    total_items = models.PositiveIntegerField(default=0)
    eta_seconds = models.FloatField(null=True, blank=True)
    stage_started_at = models.DateTimeField(null=True, blank=True)

    # Cancellation
    cancel_requested = models.BooleanField(default=False)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="cancelled_foul_reviews",
    )

    # Pipeline parameters used for this run
    window_s = models.FloatField(default=3.0)
    stride_s = models.FloatField(default=1.5)
    threshold = models.FloatField(default=0.5)

    # Results
    result_json = models.JSONField(null=True, blank=True, help_text="Full pipeline_results.json")
    extraction_meta = models.JSONField(null=True, blank=True, help_text="extraction_meta.json")
    candidates_count = models.PositiveIntegerField(default=0)
    fouls_count = models.PositiveIntegerField(default=0)
    clips_dir = models.CharField(max_length=500, blank=True, default="",
                                 help_text="Absolute path to extracted clips folder")

    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Foul Review #{self.pk} for {self.match} — {self.get_status_display()}"


class FoulCandidate(models.Model):
    """
    Individual foul candidate persisted from a FoulReviewJob.
    Stores per-candidate review decisions so they survive page refreshes.
    """

    class ReviewStatus(models.TextChoices):
        UNREVIEWED = "unreviewed", "Unreviewed"
        CONFIRMED_FOUL = "confirmed_foul", "Confirmed Foul"
        FALSE_POSITIVE = "false_positive", "False Positive"
        REVIEWED = "reviewed", "Reviewed"

    foul_review_job = models.ForeignKey(
        FoulReviewJob, on_delete=models.CASCADE, related_name="candidates"
    )
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="foul_candidates")

    # Pipeline output fields
    incident_id = models.CharField(max_length=100, blank=True, default="")
    rank = models.PositiveIntegerField(default=0)
    start_time_s = models.FloatField()
    end_time_s = models.FloatField()
    duration_s = models.FloatField(default=0)
    prob_foul = models.FloatField(null=True, blank=True)
    prob_no_foul = models.FloatField(null=True, blank=True)
    predicted_label = models.CharField(max_length=30, default="")
    clip_path = models.CharField(max_length=500, blank=True, default="")
    review_clip_path = models.CharField(
        max_length=500, blank=True, default="",
        help_text="Longer context clip for human review (model clip + padding)",
    )
    review_clip_start_s = models.FloatField(
        null=True, blank=True,
        help_text="Review clip start time in match seconds (clamped to 0).",
    )
    review_clip_end_s = models.FloatField(
        null=True, blank=True,
        help_text="Review clip end time in match seconds (clamped to video duration).",
    )

    # Review fields
    review_status = models.CharField(
        max_length=20,
        choices=ReviewStatus.choices,
        default=ReviewStatus.UNREVIEWED,
    )
    reviewer_note = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_foul_candidates",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["rank"]
        unique_together = [("foul_review_job", "rank")]

    def __str__(self):
        return f"Candidate #{self.rank} (job={self.foul_review_job_id}) — {self.predicted_label}"


class MatchFoulIncident(models.Model):
    """
    Persistent match-level foul review record.

    Created by importing LiveIncident data from a live session.
    This is the permanent match record — even if the live session is later
    deleted, these records survive as the match's foul history.
    """

    class Source(models.TextChoices):
        LIVE_IMPORT = "live_import", "Imported from Live"
        TRIM_REVIEW = "trim_review", "Trim Reviewed"
        MANUAL = "manual", "Manual"

    class Decision(models.TextChoices):
        PENDING = "pending", "Pending"
        FOUL = "foul", "Foul"
        NO_FOUL = "no_foul", "No Foul"
        DISMISSED = "dismissed", "Dismissed"

    match = models.ForeignKey(
        Match, on_delete=models.CASCADE, related_name="foul_incidents",
    )
    source_live_incident = models.ForeignKey(
        "live_mode.LiveIncident",
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="match_foul_records",
        help_text="Original LiveIncident this was imported from.",
    )
    source_type = models.CharField(
        max_length=20, choices=Source.choices, default=Source.LIVE_IMPORT,
    )

    # Timing
    offset_seconds = models.FloatField(
        null=True, blank=True,
        help_text="Seconds from recording start to incident.",
    )
    incident_timestamp = models.DateTimeField(null=True, blank=True)

    # Clip
    clip_file = models.FileField(
        upload_to="match_foul_clips/", null=True, blank=True,
    )
    clip_duration_seconds = models.FloatField(null=True, blank=True)
    trim_start_offset = models.FloatField(null=True, blank=True)
    trim_end_offset = models.FloatField(null=True, blank=True)

    # AI results
    ai_score = models.FloatField(null=True, blank=True)
    ai_label = models.CharField(max_length=30, blank=True)
    ai_anchor_seconds = models.FloatField(null=True, blank=True)
    ai_explanation_type = models.CharField(max_length=30, blank=True)
    ai_metadata = models.JSONField(default=dict, blank=True)

    # Human review
    review_decision = models.CharField(
        max_length=20, choices=Decision.choices, default=Decision.PENDING,
    )
    review_note = models.TextField(blank=True)
    trigger_type = models.CharField(max_length=30, blank=True)

    # Sync tracking
    imported_at = models.DateTimeField(auto_now_add=True)
    synced_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["offset_seconds", "imported_at"]
        unique_together = [("match", "source_live_incident")]

    def __str__(self):
        return f"MatchFoulIncident #{self.pk} ({self.review_decision}) match={self.match_id}"
