# core/api/serializers/media.py
from rest_framework import serializers
from core.models import MatchMedia


class MatchMediaListSerializer(serializers.ModelSerializer):
    """Serializer for listing match media."""
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = MatchMedia
        fields = [
            "id",
            "external_url",
            "file_url",
            "original_name",
            "size_bytes",
            "created_at",
        ]

    def get_file_url(self, obj):
        request = self.context.get("request")
        if obj.file and hasattr(obj.file, "url"):
            return request.build_absolute_uri(obj.file.url) if request else obj.file.url
        return None


class ImportMediaURLSerializer(serializers.Serializer):
    """Serializer for importing media URL."""
    external_url = serializers.URLField()
