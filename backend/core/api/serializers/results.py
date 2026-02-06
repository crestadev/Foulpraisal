# core/api/serializers/results.py
from rest_framework import serializers
from core.models import MatchResult


class MatchResultSerializer(serializers.ModelSerializer):
    """Serializer for MatchResult model."""
    home_team_name = serializers.CharField(source="match.home_team.name", read_only=True)
    away_team_name = serializers.CharField(source="match.away_team.name", read_only=True)

    class Meta:
        model = MatchResult
        fields = [
            "id",
            "match",
            "home_score",
            "away_score",
            "home_team_name",
            "away_team_name",
            "possession_home",
            "possession_away",
            "shots_home",
            "shots_away",
            "shots_on_target_home",
            "shots_on_target_away",
            "fouls_home",
            "fouls_away",
            "yellow_cards_home",
            "yellow_cards_away",
            "red_cards_home",
            "red_cards_away",
            "corners_home",
            "corners_away",
            "offsides_home",
            "offsides_away",
            "summary_json",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at", "home_team_name", "away_team_name"]


class MatchResultCreateSerializer(serializers.Serializer):
    """Serializer for creating/updating match results."""
    home_score = serializers.IntegerField(min_value=0, default=0)
    away_score = serializers.IntegerField(min_value=0, default=0)
    possession_home = serializers.IntegerField(min_value=0, max_value=100, required=False)
    possession_away = serializers.IntegerField(min_value=0, max_value=100, required=False)
    shots_home = serializers.IntegerField(min_value=0, required=False)
    shots_away = serializers.IntegerField(min_value=0, required=False)
    shots_on_target_home = serializers.IntegerField(min_value=0, required=False)
    shots_on_target_away = serializers.IntegerField(min_value=0, required=False)
    fouls_home = serializers.IntegerField(min_value=0, required=False)
    fouls_away = serializers.IntegerField(min_value=0, required=False)
    yellow_cards_home = serializers.IntegerField(min_value=0, required=False)
    yellow_cards_away = serializers.IntegerField(min_value=0, required=False)
    red_cards_home = serializers.IntegerField(min_value=0, required=False)
    red_cards_away = serializers.IntegerField(min_value=0, required=False)
    corners_home = serializers.IntegerField(min_value=0, required=False)
    corners_away = serializers.IntegerField(min_value=0, required=False)
    offsides_home = serializers.IntegerField(min_value=0, required=False)
    offsides_away = serializers.IntegerField(min_value=0, required=False)
    summary_json = serializers.JSONField(required=False, default=dict)
