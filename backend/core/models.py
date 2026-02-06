from django.contrib.auth.models import AbstractUser
from django.db import models
import uuid


class User(AbstractUser):
    email = models.EmailField(unique=True)

    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["email"]

    def __str__(self):
        return self.username

class Organisation(models.Model):
    PLAN_CHOICES = (
        ("FREE", "Free"),
        ("PREMIUM", "Premium"),
    )

    name = models.CharField(max_length=255)
    subscription_plan = models.CharField(
        max_length=10, choices=PLAN_CHOICES, default="FREE"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class OrganisationMember(models.Model):
    ROLE_CHOICES = (
        ("ORG_ADMIN", "Organisation Admin"),
        ("MANAGER", "Manager"),
        ("COACH", "Coach"),
        ("REFEREE", "Referee"),
        ("ANALYST", "Analyst"),
    )

    user = models.ForeignKey(
        "core.User", on_delete=models.CASCADE, related_name="memberships"
    )
    organisation = models.ForeignKey(
        Organisation, on_delete=models.CASCADE, related_name="members"
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES)

    class Meta:
        unique_together = ("user", "organisation")

    def __str__(self):
        return f"{self.user} - {self.organisation} ({self.role})"

class Team(models.Model):
    organisation = models.ForeignKey(
        Organisation, on_delete=models.CASCADE, related_name="teams"
    )
    name = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class TeamMembership(models.Model):
    team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="members"
    )
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="team_memberships"
    )

    class Meta:
        unique_together = ("team", "user")

    def __str__(self):
        return f"{self.user} - {self.team}"


class Player(models.Model):
    team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="players"
    )
    name = models.CharField(max_length=255)
    jersey_number = models.PositiveIntegerField()
    position = models.CharField(max_length=50, blank=True)

    class Meta:
        unique_together = ("team", "jersey_number")

    def __str__(self):
        return f"{self.name} ({self.team})"


class Match(models.Model):
    STATUS_CHOICES = (
        ("SCHEDULED", "Scheduled"),
        ("UPLOADED", "Video Uploaded"),
        ("PROCESSING", "Processing"),
        ("COMPLETED", "Completed"),
    )
    ANALYSIS_MODE_CHOICES = (
        ("UPLOAD", "Upload Video"),
        ("LIVE", "Live Camera"),
    )

    RESULT_STATUS_CHOICES = (
        ("NONE", "None"),
        ("PENDING", "Pending"),
        ("READY", "Ready"),
        ("FAILED", "Failed"),
    )


    organisation = models.ForeignKey(
        Organisation, on_delete=models.CASCADE, related_name="matches"
    )
    home_team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="home_matches"
    )
    away_team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="away_matches"
    )
    venue = models.CharField(max_length=255)
    match_date = models.DateTimeField()
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default="SCHEDULED"
    )
    analysis_mode = models.CharField(
        max_length=10, choices=ANALYSIS_MODE_CHOICES, default="UPLOAD"
    )

    result_status = models.CharField(
        max_length=10, choices=RESULT_STATUS_CHOICES, default="NONE"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.home_team} vs {self.away_team}"


class OrganisationInvite(models.Model):
    organisation = models.ForeignKey(
        Organisation, on_delete=models.CASCADE, related_name="invites"
    )
    email = models.EmailField()
    role = models.CharField(max_length=20)
    token = models.UUIDField(default=uuid.uuid4, unique=True)
    is_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.email} - {self.organisation}"

class MatchMedia(models.Model):
    match = models.ForeignKey(
        Match, on_delete=models.CASCADE, related_name="media"
    )
    uploaded_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True
    )

    # Either upload a file OR store an external URL
    file = models.FileField(upload_to="match_videos/", null=True, blank=True)
    external_url = models.URLField(null=True, blank=True)

    original_name = models.CharField(max_length=255, blank=True)
    size_bytes = models.BigIntegerField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.original_name or f"Media for Match {self.match_id}"


class ProcessingJob(models.Model):
    JOB_TYPE_CHOICES = (
        ("VIDEO_PREP", "Video Preparation"),
        ("AI_ANALYSIS", "AI Analysis (future)"),
    )

    STATUS_CHOICES = (
        ("QUEUED", "Queued"),
        ("RUNNING", "Running"),
        ("SUCCESS", "Success"),
        ("FAILED", "Failed"),
        ("CANCELLED", "Cancelled"),
    )

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="jobs")
    job_type = models.CharField(max_length=20, choices=JOB_TYPE_CHOICES, default="VIDEO_PREP")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="QUEUED")
    progress = models.PositiveIntegerField(default=0)  # 0..100
    error_message = models.TextField(blank=True)

    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.match_id} {self.job_type} {self.status}"

class LiveSession(models.Model):
    match = models.OneToOneField(Match, on_delete=models.CASCADE, related_name="live_session")
    is_active = models.BooleanField(default=False)

    # when stream time is considered "0"
    stream_start_ms = models.BigIntegerField(null=True, blank=True)

    # manual calibration (stoppage/late start)
    time_offset_seconds = models.IntegerField(default=0)

    started_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)


class LiveEvent(models.Model):
    TIME_SOURCE_CHOICES = (
        ("STREAM", "Stream Timestamp"),
        ("MANUAL", "Manual"),
        ("AI", "AI"),
    )

    session = models.ForeignKey(LiveSession, on_delete=models.CASCADE, related_name="events")
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)  # ✅ FIX

    event_type = models.CharField(max_length=50)

    # normalized (what UI/analytics use)
    event_time_seconds = models.PositiveIntegerField(default=0)

    # raw timestamp from video/stream (best for live/upload sync)
    stream_time_ms = models.BigIntegerField(null=True, blank=True)

    time_source = models.CharField(max_length=10, choices=TIME_SOURCE_CHOICES, default="MANUAL")

    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

class StreamConfig(models.Model):
    SOURCE_CHOICES = (
        ("RTSP", "RTSP"),
        ("WEBCAM", "Webcam"),
        ("URL", "URL"),
    )

    STATUS_CHOICES = (
        ("NOT_CONFIGURED", "Not Configured"),
        ("CONFIGURED", "Configured"),
        ("CONNECTING", "Connecting"),
        ("CONNECTED", "Connected"),
        ("ERROR", "Error"),
    )

    match = models.OneToOneField(Match, on_delete=models.CASCADE, related_name="stream_config")
    source_type = models.CharField(max_length=10, choices=SOURCE_CHOICES, default="RTSP")
    stream_url = models.URLField(blank=True, null=True)

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="NOT_CONFIGURED")
    last_error = models.TextField(blank=True)

    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"StreamConfig Match {self.match_id} ({self.status})"


class Incident(models.Model):
    SOURCE_CHOICES = (
        ("MANUAL", "Manual"),
        ("AI", "AI"),
    )

    STATUS_CHOICES = (
        ("OPEN", "Open"),
        ("CONFIRMED", "Confirmed"),
        ("OVERTURNED", "Overturned"),
        ("DISMISSED", "Dismissed"),

    )

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="incidents")
    linked_live_event = models.ForeignKey(
        LiveEvent, on_delete=models.SET_NULL, null=True, blank=True, related_name="incidents"
    )

    source = models.CharField(max_length=10, choices=SOURCE_CHOICES, default="MANUAL")
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="OPEN")

    incident_type = models.CharField(max_length=50)  # FOUL, GOAL, CARD, NOTE...
    event_time_seconds = models.PositiveIntegerField(default=0)
    confidence = models.FloatField(null=True, blank=True)  # AI later
    payload = models.JSONField(default=dict, blank=True)

    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="created_incidents")
    created_at = models.DateTimeField(auto_now_add=True)

    overridden_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="overridden_incidents")
    override_reason = models.TextField(blank=True)
    overridden_at = models.DateTimeField(null=True, blank=True)
    
    event_time_ms = models.BigIntegerField(default=0)
    clip_start_ms = models.BigIntegerField(default=0)
    clip_end_ms = models.BigIntegerField(default=0)

    def __str__(self):
        return f"{self.match_id} {self.incident_type} {self.status}"


class MatchResult(models.Model):
    match = models.OneToOneField(Match, on_delete=models.CASCADE, related_name="result")
    summary_json = models.JSONField(default=dict, blank=True)

    report_file = models.FileField(upload_to="match_reports/", null=True, blank=True)
    report_url = models.URLField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Result Match {self.match_id}"

class PlayerStat(models.Model):
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="player_stats")
    player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name="stats")

    minutes_played = models.FloatField(default=0)
    distance_m = models.FloatField(default=0)          # meters
    avg_speed_mps = models.FloatField(default=0)
    max_speed_mps = models.FloatField(default=0)

    sprints = models.PositiveIntegerField(default=0)
    accelerations = models.PositiveIntegerField(default=0)

    fouls_committed = models.PositiveIntegerField(default=0)
    fouls_suffered = models.PositiveIntegerField(default=0)

    confidence = models.FloatField(null=True, blank=True)  # AI quality later
    extra = models.JSONField(default=dict, blank=True)     # flexible for future metrics

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("match", "player")

    def __str__(self):
        return f"{self.match_id} - {self.player_id}"

class IncidentVideoRef(models.Model):
    REF_TYPE_CHOICES = (
        ("HLS_DVR", "HLS DVR"),
        ("UPLOAD", "Uploaded Media"),
        ("CLIP_FILE", "Exported Clip File"),
    )

    incident = models.OneToOneField("Incident", on_delete=models.CASCADE, related_name="video_ref")

    ref_type = models.CharField(max_length=20, choices=REF_TYPE_CHOICES)

    # Live (HLS DVR)
    hls_url = models.URLField(blank=True, null=True)
    dvr_window_sec = models.PositiveIntegerField(default=60)

    # Upload
    media = models.ForeignKey("MatchMedia", on_delete=models.SET_NULL, null=True, blank=True)

    # Optional exported clip (future)
    clip_file = models.FileField(upload_to="incident_clips/", null=True, blank=True)

    def __str__(self):
        return f"{self.incident_id} {self.ref_type}"
