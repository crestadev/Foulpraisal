"""
Live Mode serializers.
"""
from rest_framework import serializers
from .models import LiveSession, LiveIncident, LiveTriggerLog
from .utils.constants import PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS
from .utils.constants import TRIM_MIN_DURATION, TRIM_MAX_DURATION


class LiveSessionCreateSerializer(serializers.Serializer):
    source_type = serializers.ChoiceField(
        choices=["screen", "camera", "virtual_camera", "file_live", "rtsp"],
        default="screen",
    )
    source_name = serializers.CharField(max_length=200, required=False, default="")
    source_label = serializers.CharField(max_length=200, required=False, default="")
    source_config = serializers.DictField(required=False, default=dict)


class LiveSessionSerializer(serializers.ModelSerializer):
    incident_count = serializers.SerializerMethodField()
    pending_count = serializers.SerializerMethodField()
    reviewed_count = serializers.SerializerMethodField()
    full_recording_url = serializers.SerializerMethodField()

    source_config_summary = serializers.SerializerMethodField()
    capabilities = serializers.SerializerMethodField()
    preview_url = serializers.SerializerMethodField()

    class Meta:
        model = LiveSession
        fields = [
            "id", "organization", "source_type", "source_name",
            "source_label", "source_status", "source_config_summary",
            "preview_mode", "capabilities", "preview_url",
            "status", "started_at", "ended_at",
            "full_match_file", "full_match_duration_seconds",
            "recording_metadata", "config",
            "full_recording_url",
            "incident_count", "pending_count", "reviewed_count",
            "created_at", "updated_at",
        ]
        read_only_fields = fields

    def get_incident_count(self, obj):
        return obj.incidents.count()

    def get_pending_count(self, obj):
        return obj.incidents.filter(final_decision="pending").exclude(status="failed").count()

    def get_reviewed_count(self, obj):
        return obj.incidents.exclude(final_decision="pending").count()

    def get_full_recording_url(self, obj):
        if obj.full_match_file:
            from django.conf import settings
            return f"{settings.MEDIA_URL}{obj.full_match_file}"
        return None

    def get_source_config_summary(self, obj):
        config = dict(obj.source_config or {})
        config.pop("password", None)
        if "rtsp_url" in config and "@" in config["rtsp_url"]:
            parts = config["rtsp_url"].split("@", 1)
            config["rtsp_url"] = f"rtsp://***@{parts[1]}"
        return config

    def get_capabilities(self, obj):
        from .utils.source_normalizers import get_source_capabilities
        return get_source_capabilities(obj.source_type)

    def get_preview_url(self, obj):
        if obj.source_type == "rtsp" and obj.status == "running":
            from .services.rtsp_service import get_rtsp_preview_url
            return get_rtsp_preview_url(obj)
        return None


class LiveIncidentSerializer(serializers.ModelSerializer):
    clip_url = serializers.SerializerMethodField()

    class Meta:
        model = LiveIncident
        fields = [
            "id", "session", "trigger_type", "source_type", "trigger_reason",
            "incident_timestamp", "offset_seconds",
            "pre_trigger_seconds", "post_trigger_seconds",
            "trim_start_offset_seconds", "trim_end_offset_seconds",
            "clip_path", "clip_url",
            "intended_clip_duration_seconds", "actual_clip_duration_seconds", "clip_assembly_mode",
            "ai_score", "ai_label",
            "ai_anchor_seconds", "ai_explanation_type", "ai_metadata",
            "status", "final_decision",
            "review_note", "reviewed_at", "review_context",
            "processing_stage", "progress_percent", "processing_error",
            "created_at", "updated_at",
        ]
        read_only_fields = fields

    def get_clip_url(self, obj):
        if obj.clip_path:
            from django.conf import settings
            return f"{settings.MEDIA_URL}{obj.clip_path}"
        return None


class ManualTriggerSerializer(serializers.Serializer):
    trigger_reason = serializers.CharField(
        max_length=255, required=False, default="", allow_blank=True,
    )
    offset_seconds = serializers.FloatField(required=True)
    pre_trigger_seconds = serializers.FloatField(
        required=False, default=PRE_TRIGGER_SECONDS,
    )
    post_trigger_seconds = serializers.FloatField(
        required=False, default=POST_TRIGGER_SECONDS,
    )

    def validate_offset_seconds(self, value):
        if value < 0:
            raise serializers.ValidationError("offset_seconds must be >= 0.")
        if value > 86400:  # 24 hours max
            raise serializers.ValidationError("offset_seconds exceeds maximum (24h).")
        return value


class IncidentReviewSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["foul", "no_foul", "dismissed"])
    review_note = serializers.CharField(required=False, default="", allow_blank=True)
    review_context = serializers.ChoiceField(
        choices=["live", "post_live"], required=False, default="",
    )


class UploadSegmentsSerializer(serializers.Serializer):
    segments = serializers.ListField(
        child=serializers.FileField(),
        allow_empty=False,
    )


# ─── Trim Review ─────────────────────────────────────────────────


class TrimAnalyzeSerializer(serializers.Serializer):
    start_offset_seconds = serializers.FloatField(required=True)
    end_offset_seconds = serializers.FloatField(required=True)

    def validate_start_offset_seconds(self, value):
        if value < 0:
            raise serializers.ValidationError("start_offset must be >= 0.")
        return value

    def validate(self, data):
        start = data["start_offset_seconds"]
        end = data["end_offset_seconds"]
        if end <= start:
            raise serializers.ValidationError(
                {"end_offset_seconds": "Must be greater than start_offset_seconds."}
            )
        duration = end - start
        if duration < TRIM_MIN_DURATION:
            raise serializers.ValidationError(
                {"end_offset_seconds": f"Selected clip too short ({duration:.1f}s). Minimum is {TRIM_MIN_DURATION}s."}
            )
        if duration > TRIM_MAX_DURATION:
            raise serializers.ValidationError(
                {"start_offset_seconds": f"Selected clip too long ({duration:.1f}s). Maximum is {TRIM_MAX_DURATION}s."}
            )
        return data


class TrimSaveSerializer(serializers.Serializer):
    start_offset_seconds = serializers.FloatField(required=True)
    end_offset_seconds = serializers.FloatField(required=True)
    clip_name = serializers.CharField(required=True)
    ai_score = serializers.FloatField(required=False, allow_null=True)
    ai_label = serializers.CharField(required=False, default="", allow_blank=True)
    ai_metadata = serializers.DictField(required=False, default=dict)
