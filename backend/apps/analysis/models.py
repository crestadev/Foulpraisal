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
