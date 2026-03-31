import os

from django.conf import settings as django_settings
from rest_framework import serializers
from .models import AnalysisJob, FoulCandidate, FoulReviewJob, MatchFoulIncident, PitchCalibration


class AnalysisJobSerializer(serializers.ModelSerializer):
    match_title = serializers.CharField(source="match.title", read_only=True)
    result_video_url = serializers.SerializerMethodField()
    result_video_poster_url = serializers.SerializerMethodField()
    analytics = serializers.SerializerMethodField()

    class Meta:
        model = AnalysisJob
        fields = (
            "id",
            "match",
            "match_title",
            "status",
            "progress",
            "step_message",
            "result_json",
            "result_video_url",
            "result_video_poster_url",
            "analytics",
            "error_message",
            "created_at",
            "started_at",
            "completed_at",
        )
        read_only_fields = fields

    def get_result_video_url(self, obj):
        if obj.result_video:
            request = self.context.get("request")
            url = obj.result_video.url
            if request:
                return request.build_absolute_uri(url)
            return url
        return None

    def get_result_video_poster_url(self, obj):
        if obj.result_video_poster:
            request = self.context.get("request")
            url = obj.result_video_poster.url
            if request:
                return request.build_absolute_uri(url)
            return url
        return None

    def get_analytics(self, obj):
        """
        Normalize raw result_json into clean, predictable analytics
        the frontend can render without transformation logic.
        Returns None if no result data is available.
        """
        raw = obj.result_json
        if not raw or obj.status != AnalysisJob.Status.COMPLETED:
            return None

        from .analytics import build_analytics
        return build_analytics(raw, obj)


class PitchCalibrationSerializer(serializers.ModelSerializer):
    class Meta:
        model = PitchCalibration
        fields = (
            "id",
            "match",
            "frame_index",
            "image_points",
            "pitch_points",
            "court_width",
            "court_length",
            "notes",
            "is_valid",
            "quality",
            "avg_error",
            "max_error",
            "quality_details",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "quality", "avg_error", "max_error", "quality_details", "created_at", "updated_at")

    def validate_image_points(self, value):
        if not isinstance(value, list) or len(value) < 4:
            raise serializers.ValidationError("At least 4 image points are required.")
        for pt in value:
            if not isinstance(pt, list) or len(pt) != 2:
                raise serializers.ValidationError("Each point must be [x, y].")
            if not all(isinstance(v, (int, float)) for v in pt):
                raise serializers.ValidationError("Point coordinates must be numbers.")
        return value

    def validate_pitch_points(self, value):
        if not isinstance(value, list) or len(value) < 4:
            raise serializers.ValidationError("At least 4 pitch points are required.")
        for pt in value:
            if not isinstance(pt, list) or len(pt) != 2:
                raise serializers.ValidationError("Each point must be [x, y].")
            if not all(isinstance(v, (int, float)) for v in pt):
                raise serializers.ValidationError("Point coordinates must be numbers.")
        return value

    def validate(self, data):
        img_pts = data.get("image_points", getattr(self.instance, "image_points", None))
        pitch_pts = data.get("pitch_points", getattr(self.instance, "pitch_points", None))
        if img_pts and pitch_pts and len(img_pts) != len(pitch_pts):
            raise serializers.ValidationError(
                "image_points and pitch_points must have the same length."
            )
        return data


class FoulReviewJobSerializer(serializers.ModelSerializer):
    match_title = serializers.CharField(source="match.title", read_only=True)

    class Meta:
        model = FoulReviewJob
        fields = (
            "id",
            "match",
            "match_title",
            "status",
            "progress",
            "step_message",
            "stage",
            "stage_label",
            "processed_items",
            "total_items",
            "eta_seconds",
            "stage_started_at",
            "window_s",
            "stride_s",
            "threshold",
            "result_json",
            "extraction_meta",
            "candidates_count",
            "fouls_count",
            "clips_dir",
            "error_message",
            "cancel_requested",
            "cancelled_at",
            "cancelled_by",
            "created_at",
            "started_at",
            "completed_at",
        )
        read_only_fields = fields

    def to_representation(self, instance):
        data = super().to_representation(instance)
        candidates = data.get("result_json")
        if candidates and isinstance(candidates, list):
            media_root = os.path.normpath(str(django_settings.MEDIA_ROOT))
            for c in candidates:
                clip_path = c.get("clip_path", "")
                if clip_path:
                    normed = os.path.normpath(clip_path)
                    if normed.startswith(media_root):
                        rel = os.path.relpath(normed, media_root).replace("\\", "/")
                        c["clip_url"] = f"{django_settings.MEDIA_URL}{rel}"
                    else:
                        c["clip_url"] = None
                else:
                    c["clip_url"] = None
        return data


class FoulCandidateSerializer(serializers.ModelSerializer):
    clip_url = serializers.SerializerMethodField()
    review_clip_url = serializers.SerializerMethodField()
    reviewed_by_username = serializers.CharField(source="reviewed_by.username", read_only=True, default=None)

    class Meta:
        model = FoulCandidate
        fields = (
            "id",
            "foul_review_job",
            "match",
            "incident_id",
            "rank",
            "start_time_s",
            "end_time_s",
            "duration_s",
            "prob_foul",
            "prob_no_foul",
            "predicted_label",
            "clip_url",
            "review_clip_url",
            "review_clip_start_s",
            "review_clip_end_s",
            "review_status",
            "reviewer_note",
            "reviewed_by",
            "reviewed_by_username",
            "reviewed_at",
            "created_at",
        )
        read_only_fields = (
            "id",
            "foul_review_job",
            "match",
            "incident_id",
            "rank",
            "start_time_s",
            "end_time_s",
            "duration_s",
            "prob_foul",
            "prob_no_foul",
            "predicted_label",
            "clip_url",
            "review_clip_url",
            "review_clip_start_s",
            "review_clip_end_s",
            "reviewed_by",
            "reviewed_by_username",
            "reviewed_at",
            "created_at",
        )

    def _path_to_url(self, abs_path):
        if not abs_path:
            return None
        media_root = os.path.normpath(str(django_settings.MEDIA_ROOT))
        normed = os.path.normpath(abs_path)
        if normed.startswith(media_root):
            rel = os.path.relpath(normed, media_root).replace("\\", "/")
            return f"{django_settings.MEDIA_URL}{rel}"
        return None

    def get_clip_url(self, obj):
        return self._path_to_url(obj.clip_path)

    def get_review_clip_url(self, obj):
        return self._path_to_url(obj.review_clip_path)


class MatchFoulIncidentSerializer(serializers.ModelSerializer):
    clip_url = serializers.SerializerMethodField()
    source_type_display = serializers.CharField(source="get_source_type_display", read_only=True)
    decision_display = serializers.CharField(source="get_review_decision_display", read_only=True)

    class Meta:
        model = MatchFoulIncident
        fields = (
            "id",
            "match",
            "source_live_incident",
            "source_type",
            "source_type_display",
            "offset_seconds",
            "incident_timestamp",
            "clip_url",
            "clip_duration_seconds",
            "trim_start_offset",
            "trim_end_offset",
            "ai_score",
            "ai_label",
            "ai_anchor_seconds",
            "ai_explanation_type",
            "ai_metadata",
            "review_decision",
            "decision_display",
            "review_note",
            "trigger_type",
            "imported_at",
            "synced_at",
        )
        read_only_fields = fields

    def get_clip_url(self, obj):
        if obj.clip_file and obj.clip_file.name:
            request = self.context.get("request")
            url = obj.clip_file.url
            if request:
                return request.build_absolute_uri(url)
            return url
        return None
