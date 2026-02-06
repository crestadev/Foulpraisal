# core/api/serializers/teams.py
from rest_framework import serializers
from core.models import Team


class TeamSerializer(serializers.ModelSerializer):
    """Serializer for Team model."""
    class Meta:
        model = Team
        fields = ["id", "name", "created_at"]
