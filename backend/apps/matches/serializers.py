from rest_framework import serializers
import json
import os
import logging
import subprocess
from django.conf import settings as django_settings
from .models import (
    Match,
    PlayerLabel,
    Team,
    RosterPlayer,
    MatchTeamAssignment,
    MatchPlayerAssignment,
    MatchEvent,
)

logger = logging.getLogger(__name__)


def _probe_media_file(path: str) -> dict:
    """Probe a media file with ffprobe. Returns dict with basic info."""
    ffprobe = getattr(django_settings, "FFPROBE_BINARY", "") or ""
    result = {"ffprobe_ok": False, "size": 0}
    if not os.path.isfile(path):
        return result
    result["size"] = os.path.getsize(path)
    if not ffprobe:
        result["ffprobe_ok"] = result["size"] > 0
        return result
    try:
        cmd = [
            ffprobe, "-v", "quiet", "-print_format", "json",
            "-show_format", "-show_streams", path,
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
        if proc.returncode == 0:
            data = json.loads(proc.stdout)
            fmt = data.get("format", {})
            streams = data.get("streams", [])
            video_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
            result["ffprobe_ok"] = True
            result["format_name"] = fmt.get("format_name", "")
            result["video_codec"] = video_stream.get("codec_name", "")
            result["pix_fmt"] = video_stream.get("pix_fmt", "")
    except Exception:
        result["ffprobe_ok"] = result["size"] > 0
    return result


# ─── Global Team / Roster ───────────────────────────────────────────


class RosterPlayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = RosterPlayer
        fields = ("id", "team", "name", "jersey_number")
        read_only_fields = ("id",)


class TeamSerializer(serializers.ModelSerializer):
    """Read serializer — includes roster and logo URL."""
    player_count = serializers.IntegerField(source="roster_players.count", read_only=True)
    roster_players = RosterPlayerSerializer(many=True, read_only=True)
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = (
            "id",
            "name",
            "short_name",
            "color",
            "logo_url",
            "player_count",
            "roster_players",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_by", "created_at", "updated_at")

    def get_logo_url(self, obj):
        if obj.logo and obj.logo.name:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None


class TeamListSerializer(serializers.ModelSerializer):
    """Lightweight read serializer for the Teams list — includes match stats."""
    player_count = serializers.IntegerField(source="roster_players.count", read_only=True)
    logo_url = serializers.SerializerMethodField()
    match_count = serializers.IntegerField(read_only=True, default=0)
    latest_match_date = serializers.DateTimeField(read_only=True, default=None)
    completed_analysis_count = serializers.IntegerField(read_only=True, default=0)
    recent_opponents = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = (
            "id",
            "name",
            "short_name",
            "color",
            "logo_url",
            "player_count",
            "match_count",
            "latest_match_date",
            "completed_analysis_count",
            "recent_opponents",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_by", "created_at", "updated_at")

    def get_logo_url(self, obj):
        if obj.logo and obj.logo.name:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None

    def get_recent_opponents(self, obj):
        """Return up to 5 recent unique opponent names from actual matches."""
        opponent_map = self.context.get("opponent_map", {})
        return opponent_map.get(obj.pk, [])


class TeamDetailMatchSerializer(serializers.ModelSerializer):
    """Lightweight match serializer used inside the team detail response."""
    uploaded_by_username = serializers.CharField(source="uploaded_by.username", read_only=True)
    analysis_status = serializers.SerializerMethodField()
    foul_review_status = serializers.SerializerMethodField()
    opponent = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id",
            "title",
            "status",
            "created_at",
            "uploaded_by_username",
            "analysis_status",
            "foul_review_status",
            "opponent",
        )

    def get_analysis_status(self, obj):
        job = obj.analysis_jobs.order_by("-created_at").first()
        return job.status if job else None

    def get_foul_review_status(self, obj):
        foul = getattr(obj, "foul_reviews", None)
        if foul is None:
            return None
        job = foul.order_by("-created_at").first()
        return job.status if job else None

    def get_opponent(self, obj):
        """Return the name of the opponent team for the current team context."""
        current_team_id = self.context.get("current_team_id")
        if not current_team_id:
            return None
        for a in obj.team_assignments.all():
            if a.team_id != current_team_id:
                return a.team.name
        return None


class TeamWriteSerializer(serializers.ModelSerializer):
    """For create / update of a team (no nested roster)."""

    class Meta:
        model = Team
        fields = ("id", "name", "short_name", "color")
        read_only_fields = ("id",)


# ─── Match-specific assignment ───────────────────────────────────────


class MatchTeamAssignmentSerializer(serializers.ModelSerializer):
    team_name = serializers.CharField(source="team.name", read_only=True)
    team_color = serializers.CharField(source="team.color", read_only=True)
    team_short_name = serializers.CharField(source="team.short_name", read_only=True)
    team_logo_url = serializers.SerializerMethodField()

    class Meta:
        model = MatchTeamAssignment
        fields = ("id", "match", "slot", "team", "team_name", "team_color",
                  "team_short_name", "team_logo_url")
        read_only_fields = ("id",)

    def get_team_logo_url(self, obj):
        if obj.team.logo and obj.team.logo.name:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.team.logo.url)
            return obj.team.logo.url
        return None


class MatchPlayerAssignmentSerializer(serializers.ModelSerializer):
    player_name = serializers.CharField(source="roster_player.name", read_only=True)
    jersey_number = serializers.CharField(source="roster_player.jersey_number", read_only=True)

    class Meta:
        model = MatchPlayerAssignment
        fields = ("id", "match", "track_id", "roster_player", "player_name", "jersey_number")
        read_only_fields = ("id",)


class LatestJobField(serializers.Serializer):
    """Lightweight representation of the most recent analysis job."""

    id = serializers.IntegerField(read_only=True)
    status = serializers.CharField(read_only=True)
    progress = serializers.IntegerField(read_only=True)
    step_message = serializers.CharField(read_only=True)
    error_message = serializers.CharField(read_only=True)
    created_at = serializers.DateTimeField(read_only=True)


class PlayerLabelSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlayerLabel
        fields = ("id", "match", "track_id", "name", "jersey_number", "team")
        read_only_fields = ("id",)


class MatchSerializer(serializers.ModelSerializer):
    video = serializers.SerializerMethodField()
    uploaded_by_username = serializers.CharField(source="uploaded_by.username", read_only=True)
    latest_job = serializers.SerializerMethodField()
    player_labels = PlayerLabelSerializer(many=True, read_only=True)
    team_assignments = MatchTeamAssignmentSerializer(many=True, read_only=True)
    player_assignments = MatchPlayerAssignmentSerializer(many=True, read_only=True)
    live_context = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id",
            "title",
            "description",
            "video",
            "status",
            "source_type",
            "visibility",
            "is_archived",
            "live_session",
            "uploaded_by",
            "uploaded_by_username",
            "team_1_name",
            "team_2_name",
            "player_labels",
            "team_assignments",
            "player_assignments",
            "created_at",
            "updated_at",
            "latest_job",
            "live_context",
            # Live-import summary fields
            "imported_from_live_at",
            "goals_home",
            "goals_away",
            "yellow_cards_home",
            "yellow_cards_away",
            "red_cards_home",
            "red_cards_away",
            "substitutions_home",
            "substitutions_away",
            "foul_reviewed_count",
            "no_foul_count",
            "pending_incident_count",
            # Live import sync state
            "live_import_status",
            "live_import_started_at",
            "live_import_finished_at",
            "live_import_error",
        )
        read_only_fields = (
            "id", "status", "source_type", "is_archived", "live_session", "created_at", "updated_at",
            "imported_from_live_at",
            "goals_home", "goals_away",
            "yellow_cards_home", "yellow_cards_away",
            "red_cards_home", "red_cards_away",
            "substitutions_home", "substitutions_away",
            "foul_reviewed_count", "no_foul_count", "pending_incident_count",
            "live_import_status", "live_import_started_at", "live_import_finished_at", "live_import_error",
        )

    def get_latest_job(self, obj):
        job = obj.analysis_jobs.order_by("-created_at").first()
        if job is None:
            return None
        return LatestJobField(job).data

    def get_video(self, obj):
        if not obj.video:
            return ""

        full_path = obj.video.path
        probe = _probe_media_file(full_path)
        if not probe.get("ffprobe_ok") or probe.get("size", 0) < 2048:
            return ""

        mtime = int(os.path.getmtime(full_path))
        url = obj.video.url
        sep = "&" if "?" in url else "?"
        final_url = f"{url}{sep}v={mtime}"
        logger.info(
            "[MatchSerializer] playback source: path=%s url=%s size=%s mtime=%s format=%s codec=%s pix_fmt=%s",
            full_path,
            final_url,
            probe.get("size"),
            mtime,
            probe.get("format_name") or "",
            probe.get("video_codec") or "",
            probe.get("pix_fmt") or "",
        )
        return final_url

    def get_live_context(self, obj):
        if obj.source_type != "live":
            return None
        # Check both FK directions (Match.live_session or LiveSession.match)
        has_session = obj.live_session_id or hasattr(obj, "live_session_obj")
        if not has_session:
            return None
        if self.context.get("is_list"):
            from services.live_match_context import get_match_event_summary
            return {"event_summary": get_match_event_summary(obj)}
        from services.live_match_context import get_live_context
        return get_live_context(obj)


class MatchUpdateSerializer(serializers.ModelSerializer):
    """For PATCH updates — team names, title, description."""

    class Meta:
        model = Match
        fields = ("title", "description", "team_1_name", "team_2_name")


class MatchCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Match
        fields = ("id", "title", "description", "video")
        read_only_fields = ("id",)

    def create(self, validated_data):
        user = self.context["request"].user
        validated_data["uploaded_by"] = user
        validated_data["organization"] = getattr(user, "organization", None)
        return super().create(validated_data)


class MatchEventSerializer(serializers.ModelSerializer):
    """Serializer for the unified MatchEvent model."""
    event_type_display = serializers.CharField(source="get_event_type_display", read_only=True)
    team_name = serializers.CharField(source="team.name", read_only=True, default="")

    class Meta:
        model = MatchEvent
        fields = (
            "id", "match", "live_event", "event_type", "event_type_display",
            "event_timestamp", "offset_seconds",
            "team", "team_name",
            "primary_player_name", "secondary_player_name",
            "note", "source", "is_public",
            "created_by", "created_at", "updated_at",
        )
        read_only_fields = (
            "id", "live_event", "source", "created_by", "created_at", "updated_at",
        )


class PublicMatchSerializer(serializers.ModelSerializer):
    """
    Public-safe match serializer — no internal links, no admin data.
    For unauthenticated public web pages.
    """
    home_team = serializers.SerializerMethodField()
    away_team = serializers.SerializerMethodField()
    organization_name = serializers.CharField(source="organization.name", read_only=True, default="")
    events = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id", "title", "description",
            "status", "source_type", "visibility",
            "home_team", "away_team", "organization_name",
            "goals_home", "goals_away",
            "yellow_cards_home", "yellow_cards_away",
            "red_cards_home", "red_cards_away",
            "substitutions_home", "substitutions_away",
            "created_at", "updated_at",
        )

    def get_home_team(self, obj):
        assignment = obj.team_assignments.filter(side="home").select_related("team").first()
        if assignment and assignment.team:
            return {"id": assignment.team.id, "name": assignment.team.name, "short_name": assignment.team.short_name, "color": assignment.team.color}
        return {"name": obj.team_1_name or "Team 1"}

    def get_away_team(self, obj):
        assignment = obj.team_assignments.filter(side="away").select_related("team").first()
        if assignment and assignment.team:
            return {"id": assignment.team.id, "name": assignment.team.name, "short_name": assignment.team.short_name, "color": assignment.team.color}
        return {"name": obj.team_2_name or "Team 2"}

    def get_events(self, obj):
        events = obj.events.filter(is_public=True).order_by("offset_seconds", "created_at")
        return MatchEventSerializer(events, many=True).data


class PublicTeamSerializer(serializers.ModelSerializer):
    """Public-safe team serializer."""
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = ("id", "name", "short_name", "color", "logo_url", "created_at")

    def get_logo_url(self, obj):
        if obj.logo:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None
