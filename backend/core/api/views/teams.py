# core/api/views/teams.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated

from core.models import Team, OrganisationMember
from core.api.serializers.teams import TeamSerializer


class TeamListCreateView(APIView):
    """List and create teams for organisation."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        membership = OrganisationMember.objects.get(user=request.user)
        teams = Team.objects.filter(organisation=membership.organisation)
        serializer = TeamSerializer(teams, many=True)
        return Response(serializer.data)

    def post(self, request):
        self.check_permissions(request)

        membership = OrganisationMember.objects.get(user=request.user)

        if membership.role != "ORG_ADMIN":
            return Response(
                {"detail": "Only ORG_ADMIN can create teams"},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = TeamSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        serializer.save(organisation=membership.organisation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
