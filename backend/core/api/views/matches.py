# core/api/views/matches.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated

from core.models import Match, OrganisationMember
from core.api.serializers.matches import MatchSerializer


class MatchListCreateView(APIView):
    """List and create matches for organisation."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        membership = OrganisationMember.objects.get(user=request.user)
        matches = Match.objects.filter(organisation=membership.organisation)
        serializer = MatchSerializer(matches, many=True)
        return Response(serializer.data)

    def post(self, request):
        membership = OrganisationMember.objects.get(user=request.user)

        if membership.role not in ["ORG_ADMIN", "MANAGER"]:
            return Response(
                {"detail": "Permission denied"},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = MatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        serializer.save(organisation=membership.organisation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
