"""
Live Mode serializers.
"""
from rest_framework import serializers
from .models import LiveSession, LiveIncident


class LiveSessionSerializer(serializers.ModelSerializer):
    full_recording_url = serializers.SerializerMethodField()
    total_incidents = serializers.SerializerMethodField()
    pending_incidents = serializers.SerializerMethodField()
    reviewed_incidents = serializers.SerializerMethodField()

    class Meta:
        model = LiveSession
        fields = [
            "id",
            "name",
            "source_type",
            "source_label",
            "status",
            "started_at",
            "ended_at",
            "full_recording_url",
            "full_recording_duration_seconds",
            "recording_metadata",
            "total_incidents",
            "pending_incidents",
            "reviewed_incidents",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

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


class LiveSessionCreateSerializer(serializers.Serializer):
    source_type = serializers.CharField(max_length=30, default="screen")
    source_label = serializers.CharField(max_length=200, required=False, default="", allow_blank=True)
    name = serializers.CharField(max_length=200, required=False, default="", allow_blank=True)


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
