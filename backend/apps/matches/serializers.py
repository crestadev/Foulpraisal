from rest_framework import serializers
from .models import (
    Match,
    PlayerLabel,
    Team,
    RosterPlayer,
    MatchTeamAssignment,
    MatchPlayerAssignment,
)


# ─── Global Team / Roster ───────────────────────────────────────────


class RosterPlayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = RosterPlayer
        fields = ("id", "team", "name", "jersey_number")
        read_only_fields = ("id",)


class TeamSerializer(serializers.ModelSerializer):
    player_count = serializers.IntegerField(source="roster_players.count", read_only=True)
    roster_players = RosterPlayerSerializer(many=True, read_only=True)

    class Meta:
        model = Team
        fields = (
            "id",
            "name",
            "short_name",
            "color",
            "player_count",
            "roster_players",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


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

    class Meta:
        model = MatchTeamAssignment
        fields = ("id", "match", "slot", "team", "team_name", "team_color", "team_short_name")
        read_only_fields = ("id",)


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
    uploaded_by_username = serializers.CharField(source="uploaded_by.username", read_only=True)
    latest_job = serializers.SerializerMethodField()
    player_labels = PlayerLabelSerializer(many=True, read_only=True)
    team_assignments = MatchTeamAssignmentSerializer(many=True, read_only=True)
    player_assignments = MatchPlayerAssignmentSerializer(many=True, read_only=True)

    class Meta:
        model = Match
        fields = (
            "id",
            "title",
            "description",
            "video",
            "status",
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
        )
        read_only_fields = ("id", "status", "uploaded_by", "created_at", "updated_at")

    def get_latest_job(self, obj):
        job = obj.analysis_jobs.order_by("-created_at").first()
        if job is None:
            return None
        return LatestJobField(job).data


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
        validated_data["uploaded_by"] = self.context["request"].user
        return super().create(validated_data)
