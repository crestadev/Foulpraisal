from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.permissions import IsAdminOrAnalyst, RoleBasedMatchAccess
from .models import (
    Match,
    PlayerLabel,
    Team,
    RosterPlayer,
    MatchTeamAssignment,
    MatchPlayerAssignment,
)
from .serializers import (
    MatchSerializer,
    MatchCreateSerializer,
    MatchUpdateSerializer,
    PlayerLabelSerializer,
    TeamSerializer,
    TeamWriteSerializer,
    RosterPlayerSerializer,
    MatchTeamAssignmentSerializer,
    MatchPlayerAssignmentSerializer,
)
from . import services


class MatchListView(generics.ListAPIView):
    """List matches — admin/referee see all, analyst sees own."""

    serializer_class = MatchSerializer
    permission_classes = [RoleBasedMatchAccess]

    def get_queryset(self):
        user = self.request.user
        qs = Match.objects.select_related("uploaded_by").prefetch_related(
            "analysis_jobs",
            "player_labels",
            "team_assignments__team",
            "player_assignments__roster_player",
        )
        if user.role in ("admin", "referee"):
            return qs
        return qs.filter(uploaded_by=user)


class MatchCreateView(generics.CreateAPIView):
    """Upload a new match video — admin and analyst only."""

    serializer_class = MatchCreateSerializer
    permission_classes = [IsAdminOrAnalyst]


class MatchDetailView(generics.RetrieveAPIView):
    """Retrieve a single match — scoped by role."""

    serializer_class = MatchSerializer
    permission_classes = [RoleBasedMatchAccess]

    def get_queryset(self):
        user = self.request.user
        qs = Match.objects.select_related("uploaded_by").prefetch_related(
            "analysis_jobs",
            "player_labels",
            "team_assignments__team",
            "player_assignments__roster_player",
        )
        if user.role in ("admin", "referee"):
            return qs
        return qs.filter(uploaded_by=user)


class MatchUpdateView(APIView):
    """PATCH /api/matches/<pk>/update/ — update team names, title, etc."""

    permission_classes = [IsAdminOrAnalyst]

    def patch(self, request, pk):
        try:
            if request.user.role == "admin":
                match = Match.objects.get(pk=pk)
            else:
                match = Match.objects.get(pk=pk, uploaded_by=request.user)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = MatchUpdateSerializer(match, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(MatchSerializer(match).data)


class MatchDeleteView(APIView):
    """DELETE /api/matches/<pk>/delete/ — admin or analyst (owner) only."""

    permission_classes = [IsAdminOrAnalyst]

    def delete(self, request, pk):
        try:
            if request.user.role == "admin":
                match = Match.objects.get(pk=pk)
            else:
                match = Match.objects.get(pk=pk, uploaded_by=request.user)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if match.analysis_jobs.filter(status__in=["pending", "running"]).exists():
            return Response(
                {"detail": "Cannot delete while analysis is running."},
                status=status.HTTP_409_CONFLICT,
            )

        services.delete_match(match)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Player Labels ──────────────────────────────────────────────────


class PlayerLabelListCreateView(APIView):
    """
    GET  /api/matches/<pk>/labels/ — list labels for a match
    POST /api/matches/<pk>/labels/ — bulk create/update labels
    """

    permission_classes = [IsAdminOrAnalyst]

    def _get_match(self, request, pk):
        try:
            if request.user.role == "admin":
                return Match.objects.get(pk=pk)
            return Match.objects.get(pk=pk, uploaded_by=request.user)
        except Match.DoesNotExist:
            return None

    def get(self, request, pk):
        match = self._get_match(request, pk)
        if not match:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
        labels = match.player_labels.all()
        return Response(PlayerLabelSerializer(labels, many=True).data)

    def post(self, request, pk):
        """Accept a list of {track_id, name, jersey_number, team} and upsert."""
        match = self._get_match(request, pk)
        if not match:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        items = request.data if isinstance(request.data, list) else [request.data]
        results = []
        for item in items:
            track_id = str(item.get("track_id", "")).strip()
            if not track_id:
                continue
            label, _ = PlayerLabel.objects.update_or_create(
                match=match,
                track_id=track_id,
                defaults={
                    "name": str(item.get("name", "")).strip()[:100],
                    "jersey_number": str(item.get("jersey_number", "")).strip()[:10],
                    "team": int(item.get("team", 0)),
                },
            )
            results.append(PlayerLabelSerializer(label).data)
        return Response(results, status=status.HTTP_200_OK)


# ─── Global Teams ────────────────────────────────────────────────────


class TeamListCreateView(APIView):
    """
    GET  /api/teams/         — list all teams
    POST /api/teams/         — create a new team
    """

    def get(self, request):
        teams = Team.objects.prefetch_related("roster_players").all()
        return Response(TeamSerializer(teams, many=True).data)

    def post(self, request):
        ser = TeamWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        team = ser.save(created_by=request.user)
        return Response(
            TeamSerializer(team).data,
            status=status.HTTP_201_CREATED,
        )


class TeamDetailView(APIView):
    """
    GET    /api/teams/<pk>/  — retrieve team + roster
    PATCH  /api/teams/<pk>/  — update team metadata
    DELETE /api/teams/<pk>/  — delete team
    """

    def _get_team(self, pk):
        try:
            return Team.objects.prefetch_related("roster_players").get(pk=pk)
        except Team.DoesNotExist:
            return None

    def get(self, request, pk):
        team = self._get_team(pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(TeamSerializer(team).data)

    def patch(self, request, pk):
        team = self._get_team(pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        ser = TeamWriteSerializer(team, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(TeamSerializer(team).data)

    def delete(self, request, pk):
        team = self._get_team(pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        team.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Team Roster ─────────────────────────────────────────────────────


class RosterPlayerListCreateView(APIView):
    """
    GET  /api/teams/<team_pk>/players/  — list roster
    POST /api/teams/<team_pk>/players/  — add player to roster
    """

    def _get_team(self, pk):
        try:
            return Team.objects.get(pk=pk)
        except Team.DoesNotExist:
            return None

    def get(self, request, team_pk):
        team = self._get_team(team_pk)
        if not team:
            return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)
        players = team.roster_players.all()
        return Response(RosterPlayerSerializer(players, many=True).data)

    def post(self, request, team_pk):
        team = self._get_team(team_pk)
        if not team:
            return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)
        data = request.data.copy()
        data["team"] = team.pk
        ser = RosterPlayerSerializer(data=data)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data, status=status.HTTP_201_CREATED)


class RosterPlayerDetailView(APIView):
    """
    PATCH  /api/teams/<team_pk>/players/<pk>/  — update roster player
    DELETE /api/teams/<team_pk>/players/<pk>/  — remove from roster
    """

    def _get_player(self, team_pk, pk):
        try:
            return RosterPlayer.objects.get(pk=pk, team_id=team_pk)
        except RosterPlayer.DoesNotExist:
            return None

    def patch(self, request, team_pk, pk):
        player = self._get_player(team_pk, pk)
        if not player:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        ser = RosterPlayerSerializer(player, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)

    def delete(self, request, team_pk, pk):
        player = self._get_player(team_pk, pk)
        if not player:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        player.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Match Team / Player Assignment ─────────────────────────────────


class MatchAssignmentView(APIView):
    """
    GET  /api/matches/<pk>/assignments/  — current team & player assignments
    POST /api/matches/<pk>/assignments/  — upsert team & player assignments

    Expected POST body:
    {
      "teams": [
        {"slot": 1, "team_id": 5},
        {"slot": 2, "team_id": 8}
      ],
      "players": [
        {"track_id": "12", "roster_player_id": 42},
        ...
      ]
    }
    """

    permission_classes = [IsAdminOrAnalyst]

    def _get_match(self, request, pk):
        try:
            if request.user.role == "admin":
                return Match.objects.get(pk=pk)
            return Match.objects.get(pk=pk, uploaded_by=request.user)
        except Match.DoesNotExist:
            return None

    def get(self, request, pk):
        match = self._get_match(request, pk)
        if not match:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        team_assigns = match.team_assignments.select_related("team").all()
        player_assigns = match.player_assignments.select_related("roster_player").all()
        return Response({
            "teams": MatchTeamAssignmentSerializer(team_assigns, many=True).data,
            "players": MatchPlayerAssignmentSerializer(player_assigns, many=True).data,
        })

    def post(self, request, pk):
        match = self._get_match(request, pk)
        if not match:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        # --- team assignments --------------------------------------------------
        team_items = request.data.get("teams", [])
        for item in team_items:
            slot = item.get("slot")
            team_id = item.get("team_id")
            if slot not in (1, 2) or not team_id:
                continue
            try:
                team_obj = Team.objects.get(pk=team_id)
            except Team.DoesNotExist:
                continue
            MatchTeamAssignment.objects.update_or_create(
                match=match, slot=slot,
                defaults={"team": team_obj},
            )
            # Also sync the legacy team_X_name field for broad compatibility
            if slot == 1:
                match.team_1_name = team_obj.name
            else:
                match.team_2_name = team_obj.name
        if team_items:
            match.save(update_fields=["team_1_name", "team_2_name"])

        # --- player assignments ------------------------------------------------
        player_items = request.data.get("players", [])
        for item in player_items:
            track_id = str(item.get("track_id", "")).strip()
            rp_id = item.get("roster_player_id")
            if not track_id or not rp_id:
                continue
            try:
                rp = RosterPlayer.objects.get(pk=rp_id)
            except RosterPlayer.DoesNotExist:
                continue
            MatchPlayerAssignment.objects.update_or_create(
                match=match, track_id=track_id,
                defaults={"roster_player": rp},
            )
            # Also sync legacy PlayerLabel for backward compat
            PlayerLabel.objects.update_or_create(
                match=match, track_id=track_id,
                defaults={
                    "name": rp.name,
                    "jersey_number": rp.jersey_number,
                },
            )

        # Return refreshed data
        team_assigns = match.team_assignments.select_related("team").all()
        player_assigns = match.player_assignments.select_related("roster_player").all()
        return Response({
            "teams": MatchTeamAssignmentSerializer(team_assigns, many=True).data,
            "players": MatchPlayerAssignmentSerializer(player_assigns, many=True).data,
        })
