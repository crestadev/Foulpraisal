"""
Public web API views — unauthenticated, read-only access to published matches and teams.

All queries are delegated to the service layer in ``services/``.
Views are thin — they map HTTP → service call → serializer → response.
"""

from rest_framework import generics
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import PublicMatchSerializer, PublicTeamSerializer
from .services.public_match_service import (
    public_match_qs, live_matches, completed_matches,
    upcoming_fixtures, all_public_matches, search_matches,
    home_aggregation, public_team_ids,
)
from .services.public_team_service import (
    listed_teams, featured_teams, search_teams,
    team_public_matches, team_stats, is_public_team,
)


# ── List / Detail ────────────────────────────────────────────────────


class PublicMatchListView(generics.ListAPIView):
    """GET /api/public/matches/ — list all published matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return all_public_matches(
            search=self.request.query_params.get("search"),
            status=self.request.query_params.get("status"),
            team_id=self.request.query_params.get("team"),
        )


class PublicMatchDetailView(generics.RetrieveAPIView):
    """GET /api/public/matches/<pk>/ — single published match detail."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return public_match_qs()


# ── Aggregated Home ──────────────────────────────────────────────────


class PublicHomeView(APIView):
    """GET /api/public/home/ — aggregated data for the public home page."""
    permission_classes = [AllowAny]

    def get(self, request):
        agg = home_aggregation()
        ctx = {"request": request}
        ft = featured_teams(limit=8)

        return Response({
            "live": PublicMatchSerializer(agg["live"], many=True, context=ctx).data,
            "results": PublicMatchSerializer(agg["results"], many=True, context=ctx).data,
            "upcoming": PublicMatchSerializer(agg["upcoming"], many=True, context=ctx).data,
            "featured_teams": PublicTeamSerializer(ft, many=True, context=ctx).data,
            "counts": {
                **agg["counts"],
                "total_teams": public_team_ids().count(),
            },
        })


# ── Live / Results / Fixtures ────────────────────────────────────────


class PublicLiveView(generics.ListAPIView):
    """GET /api/public/live/ — currently live public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer
    pagination_class = None  # live matches are always few

    def get_queryset(self):
        return live_matches()


class PublicResultsView(generics.ListAPIView):
    """GET /api/public/results/ — completed public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return completed_matches(
            team_id=self.request.query_params.get("team"),
            date_from=self.request.query_params.get("from"),
            date_to=self.request.query_params.get("to"),
        )


class PublicFixturesView(generics.ListAPIView):
    """GET /api/public/fixtures/ — upcoming scheduled public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return upcoming_fixtures(
            team_id=self.request.query_params.get("team"),
        )


# ── Teams ────────────────────────────────────────────────────────────


class PublicTeamListView(generics.ListAPIView):
    """GET /api/public/teams/ — list teams from orgs that have public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicTeamSerializer

    def get_queryset(self):
        return listed_teams(search=self.request.query_params.get("search"))


class PublicTeamDetailView(generics.RetrieveAPIView):
    """GET /api/public/teams/<pk>/ — single team detail + public matches + stats."""
    permission_classes = [AllowAny]
    serializer_class = PublicTeamSerializer

    def get_queryset(self):
        # Only allow retrieving teams that have at least one public match
        return listed_teams()

    def retrieve(self, request, *args, **kwargs):
        team = self.get_object()
        team_data = self.get_serializer(team).data

        matches = team_public_matches(team)
        team_data["matches"] = PublicMatchSerializer(
            matches, many=True, context={"request": request},
        ).data

        stats, form = team_stats(team, matches_qs=matches)
        team_data["stats"] = stats
        team_data["form"] = form

        return Response(team_data)


# ── Search ───────────────────────────────────────────────────────────


class PublicSearchView(APIView):
    """GET /api/public/search/?q=... — search matches and teams."""
    permission_classes = [AllowAny]

    def get(self, request):
        q = request.query_params.get("q", "").strip()
        if not q or len(q) < 2:
            return Response({"matches": [], "teams": []})

        ctx = {"request": request}
        return Response({
            "matches": PublicMatchSerializer(
                search_matches(q), many=True, context=ctx,
            ).data,
            "teams": PublicTeamSerializer(
                search_teams(q), many=True, context=ctx,
            ).data,
        })
