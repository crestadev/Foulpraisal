# core/api/serializers/player_stats.py
from rest_framework import serializers
from core.models import PlayerStat


class PlayerStatSerializer(serializers.ModelSerializer):
    """Serializer for PlayerStat model."""
    player_name = serializers.CharField(source="player.name", read_only=True)
    player_jersey = serializers.IntegerField(source="player.jersey_number", read_only=True)
    team_name = serializers.CharField(source="player.team.name", read_only=True)

    class Meta:
        model = PlayerStat
        fields = [
            "id",
            "match",
            "player",
            "player_name",
            "player_jersey",
            "team_name",
            "minutes_played",
            "goals",
            "assists",
            "shots",
            "shots_on_target",
            "passes",
            "pass_accuracy",
            "tackles",
            "interceptions",
            "fouls_committed",
            "fouls_suffered",
            "yellow_cards",
            "red_cards",
            "distance_covered_km",
            "sprints",
            "heatmap_json",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at", "player_name", "player_jersey", "team_name"]


class PlayerStatCreateSerializer(serializers.Serializer):
    """Serializer for creating/updating player stats."""
    player_id = serializers.IntegerField()
    minutes_played = serializers.IntegerField(min_value=0, max_value=120, required=False)
    goals = serializers.IntegerField(min_value=0, required=False, default=0)
    assists = serializers.IntegerField(min_value=0, required=False, default=0)
    shots = serializers.IntegerField(min_value=0, required=False, default=0)
    shots_on_target = serializers.IntegerField(min_value=0, required=False, default=0)
    passes = serializers.IntegerField(min_value=0, required=False, default=0)
    pass_accuracy = serializers.FloatField(min_value=0, max_value=100, required=False)
    tackles = serializers.IntegerField(min_value=0, required=False, default=0)
    interceptions = serializers.IntegerField(min_value=0, required=False, default=0)
    fouls_committed = serializers.IntegerField(min_value=0, required=False, default=0)
    fouls_suffered = serializers.IntegerField(min_value=0, required=False, default=0)
    yellow_cards = serializers.IntegerField(min_value=0, max_value=2, required=False, default=0)
    red_cards = serializers.IntegerField(min_value=0, max_value=1, required=False, default=0)
    distance_covered_km = serializers.FloatField(min_value=0, required=False)
    sprints = serializers.IntegerField(min_value=0, required=False, default=0)
    heatmap_json = serializers.JSONField(required=False, default=dict)
