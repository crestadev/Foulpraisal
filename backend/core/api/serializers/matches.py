# core/api/serializers/matches.py
from rest_framework import serializers
from core.models import Match


class MatchSerializer(serializers.ModelSerializer):
    """Serializer for Match model."""
    class Meta:
        model = Match
        fields = [
            "id",
            "home_team",
            "away_team",
            "venue",
            "match_date",
            "status",
        ]
