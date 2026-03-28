from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.conf import settings as django_settings
from django.db.models import Count, Q, Max
from collections import defaultdict
import os
from apps.roles_permissions.permissions import OrgAccessActive
from apps.roles_permissions.utils import user_has_permission, get_user_organization
from services.storage import delete_file_field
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
    TeamListSerializer,
    TeamDetailMatchSerializer,
    TeamWriteSerializer,
    RosterPlayerSerializer,
    MatchTeamAssignmentSerializer,
    MatchPlayerAssignmentSerializer,
)
from . import services


def _org_match_queryset(user):
    """Return Match queryset scoped to the user's organization."""
    org = get_user_organization(user)
    qs = Match.objects.select_related("uploaded_by").prefetch_related(
        "analysis_jobs",
        "player_labels",
        "team_assignments__team",
        "player_assignments__roster_player",
    )
    if getattr(user, "is_system_owner", False) and not org:
        return qs  # system owner without org sees all
    if org:
        qs = qs.filter(organization=org)
    else:
        qs = qs.filter(uploaded_by=user)
    # Further restrict to own uploads if user lacks matches.view
    if not user_has_permission(user, "matches.view"):
        qs = qs.filter(uploaded_by=user)
    return qs


def _org_team_queryset(user):
    """Return Team queryset scoped to the user's organization."""
    org = get_user_organization(user)
    qs = Team.objects.prefetch_related("roster_players")
    if getattr(user, "is_system_owner", False) and not org:
        return qs.all()
    if org:
        return qs.filter(organization=org)
    return qs.filter(created_by=user)


class DashboardSummaryView(APIView):
    """Return aggregate counts for the dashboard — scoped by organization."""

    def get(self, request):
        user = request.user
        qs = _org_match_queryset(user)

        counts = qs.aggregate(
            total=Count("id"),
            uploaded=Count("id", filter=Q(status="uploaded")),
            processing=Count("id", filter=Q(status="processing")),
            completed=Count("id", filter=Q(status="completed")),
            failed=Count("id", filter=Q(status="failed")),
        )
        counts["teams"] = _org_team_queryset(user).count()
        return Response(counts)


class MatchListView(generics.ListAPIView):
    """List matches — scoped to the user's organization."""

    serializer_class = MatchSerializer

    def get_queryset(self):
        return _org_match_queryset(self.request.user)


class MatchCreateView(generics.CreateAPIView):
    """Upload a new match video — requires matches.create permission.
    Enforces subscription upload limits and video duration."""

    serializer_class = MatchCreateSerializer
    permission_classes = [OrgAccessActive]
    required_permission = "matches.create"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not user_has_permission(request.user, self.required_permission):
            self.permission_denied(request, message="You do not have permission to upload matches.")

    def create(self, request, *args, **kwargs):
        from apps.subscriptions.services.subscription_service import (
            can_upload, increment_usage,
        )

        org = getattr(request.user, "organization", None)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_400_BAD_REQUEST)

        # Check monthly upload limit
        allowed, reason, usage_info = can_upload(org)
        if not allowed:
            return Response(
                {"detail": reason, "code": "upload_limit_reached", "usage": usage_info},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Proceed with normal creation
        response = super().create(request, *args, **kwargs)

        # Increment usage on success
        if response.status_code == 201:
            increment_usage(org)

        return response


class MatchDetailView(generics.RetrieveAPIView):
    """Retrieve a single match — scoped by organization."""

    serializer_class = MatchSerializer

    def get_queryset(self):
        return _org_match_queryset(self.request.user)


class MatchUpdateView(APIView):
    """PATCH /api/matches/<pk>/update/ — update team names, title, etc."""

    def patch(self, request, pk):
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = MatchUpdateSerializer(match, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(MatchSerializer(match).data)


class MatchDeleteView(APIView):
    """DELETE /api/matches/<pk>/delete/ — requires matches.update permission."""

    def delete(self, request, pk):
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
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

    def _get_match(self, request, pk):
        try:
            return _org_match_queryset(request.user).get(pk=pk)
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
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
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


def _build_opponent_map(team_ids):
    """Build a dict {team_id: [opponent_name, ...]} from real match data.

    Uses a single query to fetch all assignments for the relevant matches,
    then pairs teams within each match to find opponents.
    """
    # Get all assignments for matches in which these teams participate
    match_ids = (
        MatchTeamAssignment.objects
        .filter(team_id__in=team_ids)
        .values_list("match_id", flat=True)
        .distinct()
    )
    all_assignments = (
        MatchTeamAssignment.objects
        .filter(match_id__in=match_ids)
        .select_related("team", "match")
        .order_by("-match__created_at")
    )

    # Group assignments by match
    match_groups = defaultdict(list)
    for a in all_assignments:
        match_groups[a.match_id].append(a)

    # For each target team, find opponents in each match
    opponent_map = defaultdict(list)
    team_id_set = set(team_ids)
    for _mid, group in match_groups.items():
        for a in group:
            if a.team_id not in team_id_set:
                continue
            for other in group:
                if other.team_id != a.team_id:
                    if other.team.name not in opponent_map[a.team_id]:
                        opponent_map[a.team_id].append(other.team.name)

    # Limit to 5 per team
    return {tid: names[:5] for tid, names in opponent_map.items()}


class TeamListCreateView(APIView):
    """
    GET  /api/teams/         — list teams with match stats
    POST /api/teams/         — create a new team
    """

    def get(self, request):
        teams = (
            _org_team_queryset(request.user)
            .prefetch_related("roster_players")
            .annotate(
                match_count=Count(
                    "match_assignments__match", distinct=True
                ),
                latest_match_date=Max(
                    "match_assignments__match__created_at"
                ),
                completed_analysis_count=Count(
                    "match_assignments__match",
                    filter=Q(match_assignments__match__status="completed"),
                    distinct=True,
                ),
            )
        )
        team_ids = [t.pk for t in teams]
        opponent_map = _build_opponent_map(team_ids) if team_ids else {}
        return Response(
            TeamListSerializer(teams, many=True, context={
                "request": request,
                "opponent_map": opponent_map,
            }).data
        )

    def post(self, request):
        ser = TeamWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        org = get_user_organization(request.user)
        team = ser.save(created_by=request.user, organization=org)
        return Response(
            TeamSerializer(team, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class TeamDetailView(APIView):
    """
    GET    /api/teams/<pk>/  — retrieve team + roster + linked matches
    PATCH  /api/teams/<pk>/  — update team metadata
    DELETE /api/teams/<pk>/  — delete team (+ logo cleanup)
    """

    def _get_team(self, request, pk):
        try:
            return _org_team_queryset(request.user).get(pk=pk)
        except Team.DoesNotExist:
            return None

    def get(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        # Fetch linked matches via MatchTeamAssignment
        match_ids = set(
            MatchTeamAssignment.objects
            .filter(team=team)
            .values_list("match_id", flat=True)
        )
        all_match_ids = match_ids
        matches = (
            Match.objects
            .filter(pk__in=all_match_ids)
            .select_related("uploaded_by")
            .prefetch_related(
                "analysis_jobs",
                "foul_reviews",
                "team_assignments__team",
            )
            .order_by("-created_at")
        )
        team_data = TeamSerializer(team, context={"request": request}).data
        team_data["match_count"] = matches.count()
        team_data["latest_match_date"] = (
            matches.first().created_at.isoformat() if matches.exists() else None
        )
        completed = matches.filter(status="completed").count()
        team_data["completed_analysis_count"] = completed
        team_data["matches"] = TeamDetailMatchSerializer(
            matches, many=True, context={
                "request": request,
                "current_team_id": team.pk,
            }
        ).data
        return Response(team_data)

    def patch(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        ser = TeamWriteSerializer(team, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(TeamSerializer(team, context={"request": request}).data)

    def delete(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        # Clean up logo file before deleting
        delete_file_field(team, "logo")
        team.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Team Logo ───────────────────────────────────────────────────────


class TeamAnalyticsView(APIView):
    """
    GET /api/teams/<pk>/analytics/
    Compute team stats from linked matches.
    """

    def get(self, request, pk):
        try:
            team = _org_team_queryset(request.user).get(pk=pk)
        except Team.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        # ── Collect all match IDs for this team ──
        assign_ids = set(
            MatchTeamAssignment.objects
            .filter(team=team)
            .values_list("match_id", flat=True)
        )
        all_match_ids = assign_ids
        if not all_match_ids:
            return Response(self._empty_analytics(team))

        # ── Determine home/away role per match ──
        role_map = {}
        for a in MatchTeamAssignment.objects.filter(match_id__in=all_match_ids, team=team):
            role_map[a.match_id] = "home" if a.slot == 1 else "away"

        # ── Fetch matches ──
        matches = (
            Match.objects
            .filter(pk__in=all_match_ids)
            .prefetch_related("team_assignments__team")
            .order_by("-created_at")
        )

        per_match = []
        totals = {
            "played": 0, "wins": 0, "draws": 0, "losses": 0,
            "goals_scored": 0, "goals_conceded": 0,
            "yellow_cards": 0, "red_cards": 0, "subs": 0,
            "home_played": 0, "away_played": 0,
            "home_goals_for": 0, "home_goals_against": 0,
            "away_goals_for": 0, "away_goals_against": 0,
        }

        for m in matches:
            role = role_map.get(m.pk)
            opponent_name = None
            for a in m.team_assignments.all():
                if a.team_id != team.pk:
                    opponent_name = a.team.name

            per_match.append({
                "match_id": m.pk,
                "title": m.title,
                "opponent": opponent_name or "Unknown",
                "date": m.created_at.isoformat(),
                "role": role,
                "goals_scored": 0,
                "goals_conceded": 0,
                "yellow_cards": 0,
                "red_cards": 0,
                "substitutions": 0,
                "result": None,
                "has_events": False,
            })
            totals["played"] += 1

        recent_form = []
        recent = []

        return Response({
            "team_id": team.pk,
            "team_name": team.name,
            "overview": totals,
            "form": recent,
            "form_detail": recent_form,
            "avg_cards_per_match": 0,
            "home_away": {
                "home_played": totals["home_played"],
                "away_played": totals["away_played"],
                "home_goals_for": totals["home_goals_for"],
                "home_goals_against": totals["home_goals_against"],
                "away_goals_for": totals["away_goals_for"],
                "away_goals_against": totals["away_goals_against"],
            },
            "matches": per_match,
        })

    def _empty_analytics(self, team):
        return {
            "team_id": team.pk,
            "team_name": team.name,
            "overview": {
                "played": 0, "wins": 0, "draws": 0, "losses": 0,
                "goals_scored": 0, "goals_conceded": 0,
                "yellow_cards": 0, "red_cards": 0, "subs": 0,
                "home_played": 0, "away_played": 0,
                "home_goals_for": 0, "home_goals_against": 0,
                "away_goals_for": 0, "away_goals_against": 0,
            },
            "form": [],
            "avg_cards_per_match": 0,
            "home_away": {
                "home_played": 0, "away_played": 0,
                "home_goals_for": 0, "home_goals_against": 0,
                "away_goals_for": 0, "away_goals_against": 0,
            },
            "matches": [],
        }


class TeamLogoView(APIView):
    """
    POST   /api/teams/<pk>/logo/  — upload or replace team logo
    DELETE /api/teams/<pk>/logo/  — remove team logo
    """

    ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
    MAX_SIZE = 2 * 1024 * 1024  # 2 MB

    def _get_team(self, request, pk):
        try:
            return _org_team_queryset(request.user).get(pk=pk)
        except Team.DoesNotExist:
            return None

    def post(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)

        pic = request.FILES.get("logo")
        if not pic:
            return Response({"detail": "No file provided."}, status=status.HTTP_400_BAD_REQUEST)
        if pic.content_type not in self.ALLOWED_TYPES:
            return Response(
                {"detail": "Only JPG, PNG, and WebP images are allowed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if pic.size > self.MAX_SIZE:
            return Response(
                {"detail": "Image must be smaller than 2 MB."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Remove old logo file if it exists
        if team.logo and team.logo.name:
            delete_file_field(team, "logo")

        team.logo = pic
        team.save(update_fields=["logo"])
        return Response(TeamSerializer(team, context={"request": request}).data)

    def delete(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)
        if team.logo and team.logo.name:
            delete_file_field(team, "logo")
            team.logo = None
            team.save(update_fields=["logo"])
        return Response(TeamSerializer(team, context={"request": request}).data)


# ─── Team Roster ─────────────────────────────────────────────────────


class RosterPlayerListCreateView(APIView):
    """
    GET  /api/teams/<team_pk>/players/  — list roster
    POST /api/teams/<team_pk>/players/  — add player to roster
    """

    def _get_team(self, request, pk):
        try:
            return _org_team_queryset(request.user).get(pk=pk)
        except Team.DoesNotExist:
            return None

    def get(self, request, team_pk):
        team = self._get_team(request, team_pk)
        if not team:
            return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)
        players = team.roster_players.all()
        return Response(RosterPlayerSerializer(players, many=True).data)

    def post(self, request, team_pk):
        team = self._get_team(request, team_pk)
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

    def _get_player(self, request, team_pk, pk):
        org = get_user_organization(request.user)
        try:
            lookup = {"pk": pk, "team_id": team_pk}
            if org:
                lookup["team__organization"] = org
            return RosterPlayer.objects.get(**lookup)
        except RosterPlayer.DoesNotExist:
            return None

    def patch(self, request, team_pk, pk):
        player = self._get_player(request, team_pk, pk)
        if not player:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        ser = RosterPlayerSerializer(player, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)

    def delete(self, request, team_pk, pk):
        player = self._get_player(request, team_pk, pk)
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

    def _get_match(self, request, pk):
        try:
            return _org_match_queryset(request.user).get(pk=pk)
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
                team_obj = _org_team_queryset(request.user).get(pk=team_id)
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


# ─── Unified Match Incidents ─────────────────────────────────────────


class MatchIncidentListView(APIView):
    """
    GET /api/matches/<pk>/incidents/

    Returns a unified feed of incidents from all sources:
    - FoulCandidates from AI foul review pipeline
    """

    def get(self, request, pk):
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        incidents = []

        # ── AI foul candidates ───────────────────────────────────
        from apps.analysis.models import FoulCandidate
        foul_candidates = FoulCandidate.objects.filter(
            match=match,
        ).select_related("reviewed_by").order_by("rank")

        for fc in foul_candidates:
            clip_url = None
            if fc.clip_path:
                media_root = os.path.normpath(str(django_settings.MEDIA_ROOT))
                normed = os.path.normpath(fc.clip_path)
                if normed.startswith(media_root):
                    rel = os.path.relpath(normed, media_root).replace("\\", "/")
                    clip_url = f"{django_settings.MEDIA_URL}{rel}"

            fc_review_map = {
                "unreviewed": "unreviewed",
                "confirmed_foul": "confirmed",
                "false_positive": "rejected",
                "reviewed": "reviewed",
            }
            fc_verdict = "pending"
            if fc.review_status == "confirmed_foul":
                fc_verdict = "foul"
            elif fc.review_status == "false_positive":
                fc_verdict = "no_foul"
            elif fc.review_status == "reviewed":
                fc_verdict = "foul" if fc.predicted_label == "foul" else "no_foul"

            incidents.append({
                "id": f"ai_{fc.pk}",
                "source_type": "foul_candidate",
                "source_id": fc.pk,
                "source_origin": "match_ai_review",
                "match_time_s": fc.start_time_s,
                "clip_start_s": fc.start_time_s,
                "clip_end_s": fc.end_time_s,
                "clip_url": clip_url,
                "verdict": fc_verdict,
                "confidence": fc.prob_foul,
                "predicted_label": fc.predicted_label or "",
                "review_status": fc_review_map.get(fc.review_status, "unreviewed"),
                "review_note": fc.reviewer_note or "",
                "reviewed_by_username": (
                    fc.reviewed_by.username if fc.reviewed_by else None
                ),
                "reviewed_at": fc.reviewed_at.isoformat() if fc.reviewed_at else None,
                "created_at": fc.created_at.isoformat(),
                "trigger_reason": "",
                "incident_id": fc.incident_id or "",
                "rank": fc.rank,
            })

        incidents.sort(key=lambda x: x.get("match_time_s") or 0)

        return Response({
            "count": len(incidents),
            "results": incidents,
        })
