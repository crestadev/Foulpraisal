# core/api/serializers/incidents.py
from rest_framework import serializers
from core.models import Incident, IncidentVideoRef


class IncidentVideoRefSerializer(serializers.ModelSerializer):
    """Serializer for IncidentVideoRef model."""
    media_url = serializers.SerializerMethodField()

    class Meta:
        model = IncidentVideoRef
        fields = [
            "id",
            "ref_type",
            "hls_url",
            "media_url",
            "dvr_window_sec",
        ]
        read_only_fields = ["id"]

    def get_media_url(self, obj):
        """Get the media URL for UPLOAD type refs."""
        if obj.ref_type == "UPLOAD" and obj.media:
            request = self.context.get("request")
            if obj.media.file:
                if request:
                    return request.build_absolute_uri(obj.media.file.url)
                return obj.media.file.url
            elif obj.media.external_url:
                return obj.media.external_url
        # For HLS_DVR, the hls_url field contains the URL
        if obj.ref_type == "HLS_DVR" and obj.hls_url:
            return obj.hls_url
        return None


class IncidentSerializer(serializers.ModelSerializer):
    """Serializer for Incident model (read)."""
    video_ref = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    match_info = serializers.SerializerMethodField()

    class Meta:
        model = Incident
        fields = [
            "id",
            "match",
            "match_info",
            "source",
            "status",
            "incident_type",
            "event_time_seconds",
            "event_time_ms",
            "clip_start_ms",
            "clip_end_ms",
            "confidence",
            "payload",
            "created_by",
            "created_by_name",
            "created_at",
            "overridden_by",
            "override_reason",
            "overridden_at",
            "video_ref",
        ]
        read_only_fields = ["id", "created_at", "created_by_name", "match_info"]

    def get_video_ref(self, obj):
        """Get the video reference for the incident."""
        try:
            vr = obj.video_ref
            if vr:
                return IncidentVideoRefSerializer(vr, context=self.context).data
        except IncidentVideoRef.DoesNotExist:
            pass
        return None

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.username
        return None

    def get_match_info(self, obj):
        """Include basic match info for org-wide listings."""
        if obj.match:
            return {
                "id": obj.match.id,
                "home_team": obj.match.home_team_id,
                "away_team": obj.match.away_team_id,
                "venue": obj.match.venue,
                "match_date": obj.match.match_date,
            }
        return None


class ManualIncidentCreateSerializer(serializers.Serializer):
    """Serializer for creating a manual incident (Upload Mode)."""
    label = serializers.CharField(max_length=100)
    priority = serializers.ChoiceField(
        choices=["LOW", "MEDIUM", "HIGH", "CRITICAL"],
        default="MEDIUM"
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    # Video reference info
    media_id = serializers.IntegerField(required=False, allow_null=True)
    stream_config_id = serializers.IntegerField(required=False, allow_null=True)
    start_ms = serializers.IntegerField(required=False, default=0)
    end_ms = serializers.IntegerField(required=False, allow_null=True)


class IncidentOverrideSerializer(serializers.Serializer):
    """Serializer for overriding incident verdict."""
    status = serializers.ChoiceField(
        choices=["OPEN", "CONFIRMED", "OVERTURNED", "DISMISSED"],
        required=True
    )
    override_reason = serializers.CharField(required=False, allow_blank=True, default="")


class IncidentClipUpdateSerializer(serializers.Serializer):
    """Serializer for updating incident clip boundaries."""
    clip_start_ms = serializers.IntegerField(required=False, allow_null=True)
    clip_end_ms = serializers.IntegerField(required=False, allow_null=True)
