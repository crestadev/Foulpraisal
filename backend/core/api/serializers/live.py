# core/api/serializers/live.py
from rest_framework import serializers
from core.models import LiveSession, LiveEvent


class LiveSessionSerializer(serializers.ModelSerializer):
    """Serializer for LiveSession model."""
    class Meta:
        model = LiveSession
        fields = [
            "id",
            "match",
            "status",
            "started_at",
            "ended_at",
        ]
        read_only_fields = ["id", "started_at", "ended_at"]


class LiveEventSerializer(serializers.ModelSerializer):
    """Serializer for LiveEvent model (read)."""
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = LiveEvent
        fields = [
            "id",
            "session",
            "event_type",
            "payload",
            "stream_time_ms",
            "time_source",
            "created_at",
            "created_by",
            "created_by_name",
        ]
        read_only_fields = ["id", "created_at", "created_by", "created_by_name"]

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.username
        return None


class CreateLiveEventSerializer(serializers.Serializer):
    """Serializer for creating a LiveEvent."""
    event_type = serializers.CharField(max_length=50)
    payload = serializers.JSONField(required=False, default=dict)
    stream_time_ms = serializers.IntegerField(required=False, allow_null=True)
    time_source = serializers.ChoiceField(
        choices=["STREAM", "WALL_CLOCK"],
        default="WALL_CLOCK",
        required=False
    )
