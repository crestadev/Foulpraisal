"""
Live Mode serializers.
"""
from rest_framework import serializers
from .models import LiveSession, LiveIncident, LiveMatchEvent
from .utils.constants import TRIM_MIN_SECONDS, TRIM_MAX_SECONDS


# ─── Inline team serializer for session responses ────────────────────

class _LiveTeamSerializer(serializers.Serializer):
    """Read-only team fields embedded in session responses."""
    id = serializers.IntegerField()
    name = serializers.CharField()
    short_name = serializers.CharField()
    color = serializers.CharField()
    logo_url = serializers.SerializerMethodField()

    def get_logo_url(self, obj):
        if obj.logo and obj.logo.name:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None


class LiveSessionSerializer(serializers.ModelSerializer):
    full_recording_url = serializers.SerializerMethodField()
    total_incidents = serializers.SerializerMethodField()
    pending_incidents = serializers.SerializerMethodField()
    reviewed_incidents = serializers.SerializerMethodField()
    total_events = serializers.SerializerMethodField()
    home_team_detail = _LiveTeamSerializer(source="home_team", read_only=True)
    away_team_detail = _LiveTeamSerializer(source="away_team", read_only=True)
    created_by_name = serializers.SerializerMethodField()
    preview_frame_url = serializers.SerializerMethodField()

    class Meta:
        model = LiveSession
        fields = [
            "id",
            "match",
            "name",
            "source_type",
            "source_label",
            "source_config",
            "source_status",
            "source_status_message",
            "status",
            "started_at",
            "ended_at",
            "full_recording_url",
            "full_recording_duration_seconds",
            "recording_metadata",
            "home_team",
            "away_team",
            "home_team_detail",
            "away_team_detail",
            "total_incidents",
            "pending_incidents",
            "reviewed_incidents",
            "total_events",
            "created_by",
            "created_by_name",
            "last_heartbeat_at",
            "last_segment_at",
            "is_public",
            "visibility",
            "preview_frame_url",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj):
        u = obj.created_by
        if not u:
            return None
        return u.get_full_name() or u.username

    def get_preview_frame_url(self, obj):
        if obj.status not in (obj.Status.RUNNING, obj.Status.STREAM_READY):
            return None
        from .utils.media_paths import preview_frame_path
        from pathlib import Path
        from django.conf import settings
        rel_path = preview_frame_path(obj.pk)
        abs_path = Path(settings.MEDIA_ROOT) / rel_path
        if abs_path.exists():
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_path}")
            return f"{settings.MEDIA_URL}{rel_path}"
        return None

    def get_full_recording_url(self, obj):
        if obj.full_recording_file:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.full_recording_file.url)
            return obj.full_recording_file.url
        return None

    def get_total_incidents(self, obj):
        return obj.incidents.count()

    def get_pending_incidents(self, obj):
        return obj.incidents.filter(
            status="ready_for_review", final_decision="pending"
        ).count()

    def get_reviewed_incidents(self, obj):
        return obj.incidents.exclude(final_decision="pending").count()

    def get_total_events(self, obj):
        return obj.match_events.count()


class LiveSessionCreateSerializer(serializers.Serializer):
    source_type = serializers.ChoiceField(
        choices=LiveSession.SourceType.choices,
        default=LiveSession.SourceType.SCREEN,
    )
    source_label = serializers.CharField(max_length=200, required=False, default="", allow_blank=True)
    source_config = serializers.DictField(required=False, default=dict)
    name = serializers.CharField(max_length=200, required=False, default="", allow_blank=True)
    visibility = serializers.ChoiceField(
        choices=LiveSession.Visibility.choices,
        default=LiveSession.Visibility.PRIVATE,
        required=False,
    )


class LiveIncidentSerializer(serializers.ModelSerializer):
    clip_url = serializers.SerializerMethodField()

    class Meta:
        model = LiveIncident
        fields = [
            "id",
            "live_session_id",
            "incident_timestamp",
            "offset_seconds",
            "pre_trigger_seconds",
            "post_trigger_seconds",
            "trigger_type",
            "trigger_reason",
            "trim_start_offset",
            "trim_end_offset",
            "clip_url",
            "clip_processing_mode",
            "intended_clip_duration_seconds",
            "actual_clip_duration_seconds",
            "ai_score",
            "ai_label",
            "ai_anchor_seconds",
            "ai_explanation_type",
            "ai_metadata",
            "status",
            "final_decision",
            "review_note",
            "processing_stage",
            "progress_percent",
            "processing_error",
            "processing_warning",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_clip_url(self, obj):
        if obj.clip_file:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.clip_file.url)
            return obj.clip_file.url
        return None


class ManualTriggerSerializer(serializers.Serializer):
    trigger_reason = serializers.CharField(max_length=200, required=False, default="", allow_blank=True)
    offset_seconds = serializers.FloatField(required=False, default=None, allow_null=True)


class IncidentReviewSerializer(serializers.Serializer):
    DECISION_CHOICES = ["foul", "no_foul", "dismissed"]
    decision = serializers.ChoiceField(choices=DECISION_CHOICES)
    review_note = serializers.CharField(required=False, default="", allow_blank=True)


class TrimReviewAnalyzeSerializer(serializers.Serializer):
    trim_start = serializers.FloatField(min_value=0)
    trim_end = serializers.FloatField(min_value=0)
    context_start = serializers.FloatField(min_value=0, default=0)

    def validate(self, data):
        duration = data["trim_end"] - data["trim_start"]
        if duration < TRIM_MIN_SECONDS:
            raise serializers.ValidationError(
                f"Trim duration must be at least {TRIM_MIN_SECONDS}s (got {duration:.1f}s)."
            )
        if duration > TRIM_MAX_SECONDS:
            raise serializers.ValidationError(
                f"Trim duration must not exceed {TRIM_MAX_SECONDS}s (got {duration:.1f}s)."
            )
        if data["trim_start"] >= data["trim_end"]:
            raise serializers.ValidationError("trim_start must be before trim_end.")
        return data


class TrimReviewSaveSerializer(serializers.Serializer):
    trim_start = serializers.FloatField(min_value=0)
    trim_end = serializers.FloatField(min_value=0)
    context_start = serializers.FloatField(min_value=0, default=0)
    temp_clip_path = serializers.CharField()
    ai_score = serializers.FloatField(required=False, allow_null=True)
    ai_label = serializers.CharField(required=False, default="", allow_blank=True)
    ai_metadata = serializers.DictField(required=False, default=dict)
    trigger_reason = serializers.CharField(required=False, default="", allow_blank=True)

    def validate(self, data):
        duration = data["trim_end"] - data["trim_start"]
        if duration < TRIM_MIN_SECONDS:
            raise serializers.ValidationError(
                f"Trim duration must be at least {TRIM_MIN_SECONDS}s."
            )
        if duration > TRIM_MAX_SECONDS:
            raise serializers.ValidationError(
                f"Trim duration must not exceed {TRIM_MAX_SECONDS}s."
            )
        return data


# ─── Live Match Setup (team assignment before session start) ─────────

class _InlineTeamCreateSerializer(serializers.Serializer):
    """Validates inline team creation fields."""
    name = serializers.CharField(max_length=120)
    short_name = serializers.CharField(max_length=5, min_length=2)
    color = serializers.CharField(max_length=7, required=False, default="#3b82f6")

    def validate_short_name(self, value):
        cleaned = value.strip().upper()
        if not cleaned.isalpha():
            raise serializers.ValidationError("Short name must contain only letters.")
        return cleaned


class LiveMatchSetupSerializer(serializers.Serializer):
    """
    Validates the pre-live team setup.
    Each side accepts EITHER an existing team id OR inline creation fields.
    """
    home_team_id = serializers.IntegerField(required=False, allow_null=True)
    away_team_id = serializers.IntegerField(required=False, allow_null=True)
    home_team_new = _InlineTeamCreateSerializer(required=False, allow_null=True)
    away_team_new = _InlineTeamCreateSerializer(required=False, allow_null=True)

    def validate(self, data):
        has_home_id = data.get("home_team_id") is not None
        has_home_new = data.get("home_team_new") is not None
        has_away_id = data.get("away_team_id") is not None
        has_away_new = data.get("away_team_new") is not None

        if not has_home_id and not has_home_new:
            raise serializers.ValidationError({"home_team": "Home team is required."})
        if has_home_id and has_home_new:
            raise serializers.ValidationError({"home_team": "Provide either an existing team or new team data, not both."})

        if not has_away_id and not has_away_new:
            raise serializers.ValidationError({"away_team": "Away team is required."})
        if has_away_id and has_away_new:
            raise serializers.ValidationError({"away_team": "Provide either an existing team or new team data, not both."})

        return data


# ─── Live Match Events (timeline) ────────────────────────────────────

class LiveMatchEventSerializer(serializers.ModelSerializer):
    team_detail = _LiveTeamSerializer(source="team", read_only=True)
    event_type_display = serializers.CharField(source="get_event_type_display", read_only=True)

    class Meta:
        model = LiveMatchEvent
        fields = [
            "id",
            "live_session",
            "event_type",
            "event_type_display",
            "event_timestamp",
            "offset_seconds",
            "team",
            "team_detail",
            "primary_player_name",
            "secondary_player_name",
            "note",
            "incident",
            "source",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "live_session", "event_type_display",
            "team_detail", "incident", "created_by", "created_at", "updated_at",
        ]


class LiveMatchEventCreateSerializer(serializers.Serializer):
    event_type = serializers.ChoiceField(choices=LiveMatchEvent.EventType.choices)
    offset_seconds = serializers.FloatField(required=False, allow_null=True)
    team_id = serializers.IntegerField(required=False, allow_null=True)
    primary_player_name = serializers.CharField(max_length=120, required=False, default="", allow_blank=True)
    secondary_player_name = serializers.CharField(max_length=120, required=False, default="", allow_blank=True)
    note = serializers.CharField(required=False, default="", allow_blank=True)