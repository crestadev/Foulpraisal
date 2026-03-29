"""
Public web API views — unauthenticated, read-only access to published matches and teams.
All queries are scoped to visibility == 'public' only.
"""

from rest_framework import generics, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Q

from .models import Match, Team, MatchTeamAssignment
from .serializers import PublicMatchSerializer, PublicTeamSerializer, MatchEventSerializer


class PublicMatchListView(generics.ListAPIView):
    """GET /api/public/matches/ — list all published matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        qs = (
            Match.objects
            .filter(visibility=Match.Visibility.PUBLIC, is_archived=False)
            .select_related("organization")
            .prefetch_related("team_assignments__team", "events")
            .order_by("-created_at")
        )
        # Optional filters
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(title__icontains=search) | Q(description__icontains=search))
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs


class PublicMatchDetailView(generics.RetrieveAPIView):
    """GET /api/public/matches/<pk>/ — single published match detail."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return (
            Match.objects
            .filter(visibility=Match.Visibility.PUBLIC, is_archived=False)
            .select_related("organization")
            .prefetch_related("team_assignments__team", "events")
        )


class PublicTeamListView(generics.ListAPIView):
    """GET /api/public/teams/ — list teams from orgs that have public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicTeamSerializer

    def get_queryset(self):
        # Only return teams that appear in at least one public match
        team_ids = MatchTeamAssignment.objects.filter(
            match__visibility=Match.Visibility.PUBLIC,
            match__is_archived=False,
            team__isnull=False,
        ).values_list("team_id", flat=True).distinct()
        return Team.objects.filter(id__in=team_ids).order_by("name")


class PublicTeamDetailView(generics.RetrieveAPIView):
    """GET /api/public/teams/<pk>/ — single team detail + public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicTeamSerializer

    def get_queryset(self):
        return Team.objects.all()

    def retrieve(self, request, *args, **kwargs):
        team = self.get_object()
        team_data = self.get_serializer(team).data

        # Include the team's public matches
        match_ids = MatchTeamAssignment.objects.filter(
            team=team,
            match__visibility=Match.Visibility.PUBLIC,
            match__is_archived=False,
        ).values_list("match_id", flat=True)
        matches = (
            Match.objects
            .filter(id__in=match_ids)
            .select_related("organization")
            .prefetch_related("team_assignments__team")
            .order_by("-created_at")
        )
        team_data["matches"] = PublicMatchSerializer(matches, many=True, context={"request": request}).data
        return Response(team_data)
