# core/api/serializers/stream.py
from rest_framework import serializers
from core.models import StreamConfig


class StreamConfigSerializer(serializers.ModelSerializer):
    """Serializer for StreamConfig model (read)."""
    class Meta:
        model = StreamConfig
        fields = [
            "id",
            "match",
            "hls_url",
            "dvr_enabled",
            "dvr_window_seconds",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class StreamConfigCreateSerializer(serializers.Serializer):
    """Serializer for creating/updating StreamConfig."""
    hls_url = serializers.URLField()
    dvr_enabled = serializers.BooleanField(default=True)
    dvr_window_seconds = serializers.IntegerField(default=3600, min_value=60)
