# core/api/views/players.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated

from core.models import Player, Team, OrganisationMember, TeamMembership
from core.api.serializers.players import PlayerSerializer


class PlayerListCreateView(APIView):
    """List and create players for a team."""
    permission_classes = [IsAuthenticated]

    def get(self, request, team_id):
        players = Player.objects.filter(team_id=team_id)
        serializer = PlayerSerializer(players, many=True)
        return Response(serializer.data)

    def post(self, request, team_id):
        membership = OrganisationMember.objects.get(user=request.user)

        # ORG_ADMIN allowed
        if membership.role == "ORG_ADMIN":
            team = Team.objects.get(id=team_id)

        # MANAGER allowed only for their team
        elif membership.role == "MANAGER":
            if not TeamMembership.objects.filter(
                team_id=team_id, user=request.user
            ).exists():
                return Response(
                    {"detail": "Not manager of this team"},
                    status=status.HTTP_403_FORBIDDEN,
                )
            team = Team.objects.get(id=team_id)

        else:
            return Response(
                {"detail": "Permission denied"},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = PlayerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(team=team)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
