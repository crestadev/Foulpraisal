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
    PublicationRequest,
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
    uploaded_by_first_name = serializers.CharField(source="uploaded_by.first_name", read_only=True, default="")
    uploaded_by_profile_picture = serializers.SerializerMethodField()
    uploaded_by_role = serializers.SerializerMethodField()
    latest_job = serializers.SerializerMethodField()
    player_labels = PlayerLabelSerializer(many=True, read_only=True)
    team_assignments = MatchTeamAssignmentSerializer(many=True, read_only=True)
    player_assignments = MatchPlayerAssignmentSerializer(many=True, read_only=True)
    live_context = serializers.SerializerMethodField()
    assigned_official_count = serializers.SerializerMethodField()
    assigned_analyst_count = serializers.SerializerMethodField()
    is_assigned = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id",
            "title",
            "description",
            "video",
            "status",
            "workflow_state",
            "source_type",
            "planned_source",
            "visibility",
            "is_archived",
            "live_session",
            "uploaded_by",
            "uploaded_by_username",
            "uploaded_by_first_name",
            "uploaded_by_profile_picture",
            "uploaded_by_role",
            "team_1_name",
            "team_2_name",
            "competition",
            "stage",
            "venue",
            "notes",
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
            # Publication fields
            "scheduled_kickoff",
            "video_is_public",
            "ai_annotated_video_is_public",
            "ai_stats_is_public",
            "was_live_public",
            "public_publish_confirmed_at",
            "publish_after_live_prompt_shown",
            # Live import sync state
            "live_import_status",
            "live_import_started_at",
            "live_import_finished_at",
            "live_import_error",
            # Personnel assignment counts
            "assigned_official_count",
            "assigned_analyst_count",
            "is_assigned",
        )
        read_only_fields = (
            "id", "is_archived", "live_session", "workflow_state", "created_at", "updated_at",
            "imported_from_live_at",
            "goals_home", "goals_away",
            "yellow_cards_home", "yellow_cards_away",
            "red_cards_home", "red_cards_away",
            "substitutions_home", "substitutions_away",
            "foul_reviewed_count", "no_foul_count", "pending_incident_count",
            "live_import_status", "live_import_started_at", "live_import_finished_at", "live_import_error",
            "was_live_public", "public_publish_confirmed_at", "publish_after_live_prompt_shown",
        )

    def get_latest_job(self, obj):
        jobs = obj.analysis_jobs.all()
        if not jobs:
            return None
        latest = max(jobs, key=lambda j: j.created_at)
        return LatestJobField(latest).data

    def get_uploaded_by_profile_picture(self, obj):
        user = obj.uploaded_by
        if not user or not getattr(user, "profile_picture", None):
            return None
        request = self.context.get("request")
        if request:
            return request.build_absolute_uri(user.profile_picture.url)
        return user.profile_picture.url

    def get_uploaded_by_role(self, obj):
        user = obj.uploaded_by
        if not user:
            return None
        # Prefer RBAC display name, fall back to legacy role field
        user_role = getattr(user, "user_role", None)
        if user_role and getattr(user_role, "role", None):
            return user_role.role.display_name
        return user.get_role_display() if hasattr(user, "get_role_display") else user.role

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

    def get_assigned_official_count(self, obj):
        return getattr(obj, "referee_assignments", obj.__class__.objects.none()).count()

    def get_assigned_analyst_count(self, obj):
        return getattr(obj, "analyst_assignments", obj.__class__.objects.none()).count()

    def get_is_assigned(self, obj):
        """True if the requesting user is assigned to this match (analyst or referee).
        Team managers get read-only access — always False."""
        request = self.context.get("request")
        if not request or not request.user or not request.user.is_authenticated:
            return False
        user = request.user
        if getattr(user, "is_system_owner", False):
            return True
        from apps.roles_permissions.permission_service import (
            is_org_admin, is_competition_manager, is_team_manager,
            get_assigned_match_ids,
        )
        # Unrestricted roles always have full access
        if is_org_admin(user) or is_competition_manager(user):
            return True
        # Team managers have read-only access to team-related matches
        if is_team_manager(user):
            return False
        # Analyst/referee own uploads get full access
        if obj.uploaded_by_id == user.pk:
            return True
        assigned_ids = get_assigned_match_ids(user)
        return obj.pk in assigned_ids


class MatchListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for list views — avoids ffprobe, N+1 queries."""

    uploaded_by_username = serializers.CharField(source="uploaded_by.username", read_only=True)
    uploaded_by_first_name = serializers.CharField(source="uploaded_by.first_name", read_only=True, default="")
    uploaded_by_profile_picture = serializers.SerializerMethodField()
    uploaded_by_role = serializers.SerializerMethodField()
    has_video = serializers.SerializerMethodField()
    latest_job = serializers.SerializerMethodField()
    team_assignments = MatchTeamAssignmentSerializer(many=True, read_only=True)
    live_context = serializers.SerializerMethodField()
    # Annotated counts from queryset — no extra queries
    assigned_official_count = serializers.IntegerField(read_only=True, default=0)
    assigned_analyst_count = serializers.IntegerField(read_only=True, default=0)
    is_assigned = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id",
            "title",
            "description",
            "has_video",
            "status",
            "workflow_state",
            "source_type",
            "planned_source",
            "visibility",
            "is_archived",
            "live_session",
            "uploaded_by",
            "uploaded_by_username",
            "uploaded_by_first_name",
            "uploaded_by_profile_picture",
            "uploaded_by_role",
            "team_1_name",
            "team_2_name",
            "competition",
            "stage",
            "venue",
            "created_at",
            "updated_at",
            "latest_job",
            "team_assignments",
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
            # Publication
            "scheduled_kickoff",
            "video_is_public",
            "ai_annotated_video_is_public",
            "ai_stats_is_public",
            "was_live_public",
            # Live import sync state
            "live_import_status",
            # Personnel assignment counts (annotated)
            "assigned_official_count",
            "assigned_analyst_count",
            "is_assigned",
        )

    def get_has_video(self, obj):
        return bool(obj.video)

    def get_uploaded_by_profile_picture(self, obj):
        user = obj.uploaded_by
        if not user or not getattr(user, "profile_picture", None):
            return None
        request = self.context.get("request")
        if request:
            return request.build_absolute_uri(user.profile_picture.url)
        return user.profile_picture.url

    def get_uploaded_by_role(self, obj):
        user = obj.uploaded_by
        if not user:
            return None
        user_role = getattr(user, "user_role", None)
        if user_role and getattr(user_role, "role", None):
            return user_role.role.display_name
        return user.get_role_display() if hasattr(user, "get_role_display") else user.role

    def get_live_context(self, obj):
        if obj.source_type != "live":
            return None
        has_session = obj.live_session_id or hasattr(obj, "live_session_obj")
        if not has_session:
            return None
        # Use bulk-computed summary from context if available (list views)
        bulk_summaries = self.context.get("live_event_summaries")
        if bulk_summaries is not None:
            summary = bulk_summaries.get(obj.pk)
            return {"event_summary": summary}
        # Fallback for non-list views
        from services.live_match_context import get_match_event_summary
        return {"event_summary": get_match_event_summary(obj)}

    def get_latest_job(self, obj):
        # Use prefetched analysis_jobs — iterate in Python to avoid extra query
        jobs = obj.analysis_jobs.all()
        if not jobs:
            return None
        latest = max(jobs, key=lambda j: j.created_at)
        return LatestJobField(latest).data

    def get_is_assigned(self, obj):
        """True if the requesting user is assigned to this match."""
        request = self.context.get("request")
        if not request or not request.user or not request.user.is_authenticated:
            return False
        user = request.user
        if getattr(user, "is_system_owner", False):
            return True
        from apps.roles_permissions.permission_service import (
            is_org_admin, is_competition_manager, is_team_manager,
            get_assigned_match_ids,
        )
        if is_org_admin(user) or is_competition_manager(user):
            return True
        if is_team_manager(user):
            return False
        # Own uploads get full access
        if obj.uploaded_by_id == user.pk:
            return True
        assigned_ids = get_assigned_match_ids(user)
        return obj.pk in assigned_ids


class MatchUpdateSerializer(serializers.ModelSerializer):
    """For PATCH updates — team names, title, description, competition, stage, notes."""

    class Meta:
        model = Match
        fields = ("title", "description", "team_1_name", "team_2_name",
                  "competition", "stage", "notes", "scheduled_kickoff", "visibility")


class MatchCreateSerializer(serializers.ModelSerializer):
    """Upload-flow: creates a Match with video file → status='uploaded', source_type='upload'."""
    class Meta:
        model = Match
        fields = ("id", "title", "description", "video")
        read_only_fields = ("id",)

    def validate_video(self, value):
        from apps.matches.validators import validate_video_file
        validate_video_file(value)
        return value

    def create(self, validated_data):
        from apps.matches.services.match_lifecycle_service import (
            set_match_owner, determine_initial_status,
        )
        user = self.context["request"].user
        match = Match(**validated_data)
        set_match_owner(match, user)
        match.status = determine_initial_status(has_video=True)
        match.source_type = Match.SourceType.UPLOAD
        match.save()
        return match


class MatchManualCreateSerializer(serializers.ModelSerializer):
    """Manual match creation by Org Admin / Competition Manager — no video required."""
    home_team = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    away_team = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    assign_officials = serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False, default=list,
    )
    assign_analysts = serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False, default=list,
    )

    class Meta:
        model = Match
        fields = (
            "id", "title", "scheduled_kickoff", "planned_source",
            "visibility", "competition", "stage", "venue", "notes",
            "home_team", "away_team",
            "assign_officials", "assign_analysts",
        )
        read_only_fields = ("id",)

    def validate_planned_source(self, value):
        valid = [c[0] for c in Match.SourceType.choices]
        if value and value not in valid:
            raise serializers.ValidationError(f"Must be one of {valid}.")
        return value or Match.SourceType.UNDECIDED

    def validate_visibility(self, value):
        """Default to org_only if not specified."""
        return value or "org_only"

    def validate(self, attrs):
        """Enforce mandatory assignment based on planned_source."""
        planned = attrs.get("planned_source", "undecided")
        officials = attrs.get("assign_officials", [])
        analysts = attrs.get("assign_analysts", [])

        from apps.roles_permissions.permission_service import is_competition_manager
        user = self.context["request"].user
        if is_competition_manager(user):
            if planned == "live" and not officials:
                raise serializers.ValidationError({
                    "assign_officials": "A referee must be assigned for live session fixtures."
                })
            if planned == "upload" and not analysts:
                raise serializers.ValidationError({
                    "assign_analysts": "An analyst must be assigned for video upload fixtures."
                })
        return attrs

    def create(self, validated_data):
        from .models import MatchTeamAssignment, Team
        from apps.matches.services.match_lifecycle_service import (
            set_match_owner, determine_initial_status, check_duplicate,
        )
        user = self.context["request"].user
        org = getattr(user, "organization", None)
        home_team_id = validated_data.pop("home_team", None)
        away_team_id = validated_data.pop("away_team", None)
        official_ids = validated_data.pop("assign_officials", [])
        analyst_ids = validated_data.pop("assign_analysts", [])

        # ── Duplicate prevention ──────────────────────────────────
        home_name = away_name = None
        if home_team_id:
            try:
                home_name = Team.objects.get(pk=home_team_id, organization=org).name
            except Team.DoesNotExist:
                pass
        if away_team_id:
            try:
                away_name = Team.objects.get(pk=away_team_id, organization=org).name
            except Team.DoesNotExist:
                pass
        dup = check_duplicate(
            org,
            home_team=home_name,
            away_team=away_name,
            kickoff=validated_data.get("scheduled_kickoff"),
        )
        if dup:
            raise serializers.ValidationError(
                {"title": f"A similar match already exists: \"{dup.title}\" (#{dup.pk}). "
                          "Change the teams or kickoff time, or use the existing match."}
            )

        match = Match(**validated_data)
        set_match_owner(match, user)
        match.source_type = validated_data.get("planned_source", Match.SourceType.UNDECIDED)
        match.status = determine_initial_status(
            has_kickoff=bool(validated_data.get("scheduled_kickoff")),
        )
        # Sync workflow_state with status for non-analyst creators
        from apps.roles_permissions.permission_service import is_analyst as _is_analyst
        if not _is_analyst(user):
            if match.status == Match.Status.SCHEDULED:
                match.workflow_state = "scheduled"
        match.save()

        # Create team assignments if provided
        if home_team_id:
            try:
                team = Team.objects.get(pk=home_team_id, organization=org)
                MatchTeamAssignment.objects.create(match=match, team=team, slot=1)
                match.team_1_name = team.name
            except Team.DoesNotExist:
                pass
        if away_team_id:
            try:
                team = Team.objects.get(pk=away_team_id, organization=org)
                MatchTeamAssignment.objects.create(match=match, team=team, slot=2)
                match.team_2_name = team.name
            except Team.DoesNotExist:
                pass
        if home_team_id or away_team_id:
            match.save(update_fields=["team_1_name", "team_2_name"])

        # ── Create official/analyst assignments if provided ──
        from apps.roles_permissions.models import RefereeAssignment, AnalystAssignment
        from apps.accounts.models import User

        if official_ids and org:
            for uid in official_ids:
                try:
                    u = User.objects.get(pk=uid, organization=org)
                    RefereeAssignment.objects.get_or_create(
                        user=u, match=match, defaults={"organization": org},
                    )
                except User.DoesNotExist:
                    pass

        if analyst_ids and org:
            for uid in analyst_ids:
                try:
                    u = User.objects.get(pk=uid, organization=org)
                    AnalystAssignment.objects.get_or_create(
                        user=u, match=match, defaults={"organization": org},
                    )
                except User.DoesNotExist:
                    pass

        return match


class MatchEventSerializer(serializers.ModelSerializer):
    """Serializer for the unified MatchEvent model."""
    event_type_display = serializers.CharField(source="get_event_type_display", read_only=True)
    team_name = serializers.CharField(source="team.name", read_only=True, default="")
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = MatchEvent
        fields = (
            "id", "match", "live_event", "event_type", "event_type_display",
            "event_timestamp", "offset_seconds", "match_minute",
            "team", "team_name",
            "primary_player_name", "secondary_player_name",
            "note", "source", "status", "is_public",
            "created_by", "created_by_name", "created_at", "updated_at",
        )
        read_only_fields = (
            "id", "match", "live_event", "source", "is_public",
            "created_by", "created_at", "updated_at",
        )

    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.get_full_name() or obj.created_by.username
        return ""


class MatchEventWriteSerializer(serializers.Serializer):
    """Write serializer for creating/updating match events via the service layer."""
    event_type = serializers.ChoiceField(choices=MatchEvent.EventType.choices)
    offset_seconds = serializers.FloatField(required=False, allow_null=True)
    match_minute = serializers.IntegerField(required=False, allow_null=True)
    team = serializers.PrimaryKeyRelatedField(
        queryset=Team.objects.all(), required=False, allow_null=True,
    )
    primary_player_name = serializers.CharField(required=False, allow_blank=True, default="")
    secondary_player_name = serializers.CharField(required=False, allow_blank=True, default="")
    note = serializers.CharField(required=False, allow_blank=True, default="")
    status = serializers.ChoiceField(
        choices=MatchEvent.EventStatus.choices,
        required=False,
        default="confirmed",
    )


class PublicEventSerializer(serializers.ModelSerializer):
    """Lightweight event serializer for public timelines — no internal IDs."""
    team_name = serializers.CharField(source="team.name", read_only=True, default="")

    class Meta:
        model = MatchEvent
        fields = (
            "id", "event_type", "offset_seconds",
            "team_name", "primary_player_name", "secondary_player_name",
            "note", "created_at",
        )


class PublicMatchSerializer(serializers.ModelSerializer):
    """
    Public-safe match serializer — no internal links, no admin data.
    For unauthenticated public web pages.

    During live matches the static model fields (goals_home etc.) are 0
    because they are only populated at session stop.  We override them
    with event-derived counts so list views show real-time scores.
    """
    home_team = serializers.SerializerMethodField()
    away_team = serializers.SerializerMethodField()
    organization_name = serializers.CharField(source="organization.name", read_only=True, default="")
    events = serializers.SerializerMethodField()
    video_url = serializers.SerializerMethodField()
    is_live = serializers.SerializerMethodField()
    public_label = serializers.SerializerMethodField()
    goals_home = serializers.SerializerMethodField()
    goals_away = serializers.SerializerMethodField()
    yellow_cards_home = serializers.SerializerMethodField()
    yellow_cards_away = serializers.SerializerMethodField()
    red_cards_home = serializers.SerializerMethodField()
    red_cards_away = serializers.SerializerMethodField()
    substitutions_home = serializers.SerializerMethodField()
    substitutions_away = serializers.SerializerMethodField()
    has_ai_analysis = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id", "title", "description",
            "status", "workflow_state", "public_label", "source_type",
            "home_team", "away_team", "organization_name",
            "competition", "stage", "venue",
            "goals_home", "goals_away",
            "yellow_cards_home", "yellow_cards_away",
            "red_cards_home", "red_cards_away",
            "substitutions_home", "substitutions_away",
            "scheduled_kickoff", "cancelled_at", "video_url", "is_live",
            "has_ai_analysis",
            "events",
            "created_at", "updated_at",
        )

    def _team_dict(self, team):
        """Serialize a Team instance into a public-safe dict."""
        logo = None
        if team.logo and team.logo.name:
            req = self.context.get("request")
            logo = req.build_absolute_uri(team.logo.url) if req else team.logo.url
        return {"id": team.id, "name": team.name, "short_name": team.short_name, "color": team.color, "logo_url": logo}

    def get_home_team(self, obj):
        assignment = obj.team_assignments.filter(slot=1).select_related("team").first()
        if assignment and assignment.team:
            return self._team_dict(assignment.team)
        return {"name": obj.team_1_name or "Team 1"}

    def get_away_team(self, obj):
        assignment = obj.team_assignments.filter(slot=2).select_related("team").first()
        if assignment and assignment.team:
            return self._team_dict(assignment.team)
        return {"name": obj.team_2_name or "Team 2"}

    def get_events(self, obj):
        events = obj.events.filter(is_public=True).order_by("offset_seconds", "created_at")
        return PublicEventSerializer(events, many=True).data

    def get_video_url(self, obj):
        if obj.video_is_public and obj.video and obj.video.name:
            req = self.context.get("request")
            return req.build_absolute_uri(obj.video.url) if req else obj.video.url
        return None

    def get_is_live(self, obj):
        if obj.status == Match.Status.LIVE and hasattr(obj, "live_session"):
            session = getattr(obj, "live_session", None)
            if session and session.status in ("running", "stream_ready"):
                return True
        return False

    # ── Live-aware stat fields ────────────────────────────────────
    def _get_live_stats(self, obj):
        """Cache event-derived stats per match within the serializer context."""
        cache = self.context.setdefault("_live_stats_cache", {})
        if obj.pk not in cache:
            if obj.status == Match.Status.LIVE:
                from apps.matches.services.match_event_service import compute_public_stats
                cache[obj.pk] = compute_public_stats(obj)
            else:
                cache[obj.pk] = None
        return cache[obj.pk]

    def _stat(self, obj, model_field, stat_key, side):
        stats = self._get_live_stats(obj)
        if stats is not None:
            return stats.get(stat_key, {}).get(side, 0)
        return getattr(obj, model_field)

    def get_goals_home(self, obj):
        return self._stat(obj, "goals_home", "goals", "home")

    def get_goals_away(self, obj):
        return self._stat(obj, "goals_away", "goals", "away")

    def get_yellow_cards_home(self, obj):
        return self._stat(obj, "yellow_cards_home", "yellow_cards", "home")

    def get_yellow_cards_away(self, obj):
        return self._stat(obj, "yellow_cards_away", "yellow_cards", "away")

    def get_red_cards_home(self, obj):
        return self._stat(obj, "red_cards_home", "red_cards", "home")

    def get_red_cards_away(self, obj):
        return self._stat(obj, "red_cards_away", "red_cards", "away")

    def get_substitutions_home(self, obj):
        return self._stat(obj, "substitutions_home", "substitutions", "home")

    def get_substitutions_away(self, obj):
        return self._stat(obj, "substitutions_away", "substitutions", "away")

    def get_has_ai_analysis(self, obj):
        return obj.analysis_jobs.filter(status="completed").exists()

    def get_public_label(self, obj):
        from apps.matches.services.match_lifecycle_service import public_label
        return public_label(obj.status, workflow_state=obj.workflow_state)


class PublicTeamSerializer(serializers.ModelSerializer):
    """Public-safe team serializer."""
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = ("id", "name", "short_name", "color", "logo_url", "created_at")

    def get_logo_url(self, obj):
        if obj.logo and obj.logo.name:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.logo.url)
            return obj.logo.url
        return None


class PublicationRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.SerializerMethodField()
    requested_by_role = serializers.SerializerMethodField()
    match_title = serializers.CharField(source="match.title", read_only=True)
    match_status = serializers.CharField(source="match.status", read_only=True)
    match_visibility = serializers.CharField(source="match.visibility", read_only=True)
    match_competition = serializers.CharField(source="match.competition", read_only=True, default="")
    match_venue = serializers.CharField(source="match.venue", read_only=True, default="")
    match_scheduled_kickoff = serializers.DateTimeField(source="match.scheduled_kickoff", read_only=True)
    match_teams = serializers.SerializerMethodField()
    match_score = serializers.SerializerMethodField()

    class Meta:
        model = PublicationRequest
        fields = (
            "id", "match", "reason", "requested_visibility", "status",
            "requested_by", "requested_by_name", "requested_by_role", "match_title",
            "match_status", "match_visibility", "match_competition", "match_venue",
            "match_scheduled_kickoff", "match_teams", "match_score",
            "reviewed_by", "reviewed_at", "created_at",
        )
        read_only_fields = ("id", "status", "requested_by", "reviewed_by", "reviewed_at", "created_at")

    def get_requested_by_name(self, obj):
        u = obj.requested_by
        return f"{u.first_name} {u.last_name}".strip() or u.username

    def get_requested_by_role(self, obj):
        from apps.roles_permissions.permission_service import get_role_name
        return get_role_name(obj.requested_by)

    def get_match_teams(self, obj):
        m = obj.match
        assignments = getattr(m, "team_assignments", None)
        if assignments:
            teams = []
            for a in assignments.all():
                teams.append({"slot": a.slot, "name": a.team.name if a.team else ""})
            if teams:
                return sorted(teams, key=lambda t: t["slot"])
        return [
            {"slot": 1, "name": m.team_1_name or "Team 1"},
            {"slot": 2, "name": m.team_2_name or "Team 2"},
        ]

    def get_match_score(self, obj):
        m = obj.match
        if m.goals_home is not None and m.goals_away is not None:
            return {"home": m.goals_home, "away": m.goals_away}
        return None
