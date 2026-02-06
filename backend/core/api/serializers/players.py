# core/api/serializers/players.py
from rest_framework import serializers
from core.models import Player


class PlayerSerializer(serializers.ModelSerializer):
    """Serializer for Player model."""
    class Meta:
        model = Player
        fields = ["id", "name", "jersey_number", "position"]
