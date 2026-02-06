# core/api/views/player_stats.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404

from core.models import Match, Player, PlayerStat, OrganisationMember
from core.api.serializers.player_stats import PlayerStatSerializer


class MatchPlayerStatsView(APIView):
    """Get player stats for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        qs = PlayerStat.objects.filter(match=match).select_related(
            "player", "player__team"
        ).order_by("player__team__name", "player__jersey_number")
        return Response(PlayerStatSerializer(qs, many=True).data)
