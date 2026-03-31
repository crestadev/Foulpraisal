from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.conf import settings as django_settings
from django.db.models import Count, Q, Max
from collections import defaultdict
import os
from apps.roles_permissions.permissions import OrgAccessActive
from apps.roles_permissions.utils import user_has_permission, get_user_organization
from apps.roles_permissions.permission_service import (
    can_hard_delete_temporary, can_hard_delete_any,
    can_archive_match, can_delete_team, can_manage_team, can_create_team,
    is_org_admin, is_system_owner, is_analyst, is_team_manager,
)
from services.audit import log_action
from services.storage import delete_file_field
from .models import (
    Match,
    PlayerLabel,
    Team,
    RosterPlayer,
    MatchTeamAssignment,
    MatchPlayerAssignment,
    MatchEvent,
)
from .serializers import (
    MatchSerializer,
    MatchCreateSerializer,
    MatchManualCreateSerializer,
    MatchUpdateSerializer,
    PlayerLabelSerializer,
    TeamSerializer,
    TeamListSerializer,
    TeamDetailMatchSerializer,
    TeamWriteSerializer,
    RosterPlayerSerializer,
    MatchTeamAssignmentSerializer,
    MatchPlayerAssignmentSerializer,
    MatchEventSerializer,
)
from . import services


def _org_match_queryset(user, *, scope="all"):
    """
    Return Match queryset scoped by org + visibility rules.

    scope values:
      "all"  — default; apply visibility rules per role
      "mine" — only matches owned/uploaded by this user
      "org"  — only org_only/public matches (exclude other users' private)

    Access rules:
      - System Owner (no org): sees everything
      - Org Admin / System Owner: sees ALL org matches (any visibility)
      - Analyst: sees own matches + org matches with visibility org_only/public
      - No matches.view permission: sees own matches only
    """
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

    # If user lacks matches.view entirely, restrict to own uploads only.
    if not user_has_permission(user, "matches.view"):
        return qs.filter(uploaded_by=user, is_archived=False)

    # Apply scope / visibility rules
    if scope == "mine":
        qs = qs.filter(uploaded_by=user)
    elif scope == "org":
        qs = qs.filter(visibility__in=["org_only", "public"]).exclude(uploaded_by=user)
    else:
        # scope == "all": role-based visibility
        if is_org_admin(user) or is_system_owner(user):
            pass  # admin sees everything in the org
        elif is_team_manager(user):
            # Team managers see matches linked to their assigned teams
            from apps.roles_permissions.models import TeamManagerAssignment
            managed_ids = set(
                TeamManagerAssignment.objects.filter(user=user)
                .values_list("team_id", flat=True)
            )
            if managed_ids:
                from apps.matches.models import MatchTeamAssignment as MTA
                match_ids = set(MTA.objects.filter(team_id__in=managed_ids).values_list("match_id", flat=True))
                qs = qs.filter(Q(pk__in=match_ids) | Q(uploaded_by=user))
            else:
                qs = qs.filter(uploaded_by=user)
        elif is_analyst(user):
            # Own matches (any visibility) + others' matches that are org_only/public
            qs = qs.filter(
                Q(uploaded_by=user)
                | Q(visibility__in=["org_only", "public"])
            )
        else:
            # Fallback (e.g. referee) — own matches only
            qs = qs.filter(uploaded_by=user)

    return qs.filter(is_archived=False)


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
            draft=Count("id", filter=Q(status="draft")),
            scheduled=Count("id", filter=Q(status="scheduled")),
            uploaded=Count("id", filter=Q(status="uploaded")),
            processing=Count("id", filter=Q(status="processing")),
            completed=Count("id", filter=Q(status="completed")),
            failed=Count("id", filter=Q(status="failed")),
            live=Count("id", filter=Q(status="live")),
        )
        counts["teams"] = _org_team_queryset(user).count()
        return Response(counts)


class MatchListView(generics.ListAPIView):
    """List matches — scoped to the user's organization + visibility rules.

    Query params:
      scope  — "all" (default), "mine", "org"
    """

    serializer_class = MatchSerializer

    def get_queryset(self):
        scope = self.request.query_params.get("scope", "all")
        if scope not in ("all", "mine", "org"):
            scope = "all"
        return _org_match_queryset(self.request.user, scope=scope)

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["is_list"] = True
        return ctx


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


class MatchManualCreateView(APIView):
    """POST /api/matches/manual-create/ — create a match record manually (no video).
    Only Org Admin (or system owner) can create matches."""

    def post(self, request):
        if not (is_org_admin(request.user) or is_system_owner(request.user)):
            return Response(
                {"detail": "Only organization admins can create matches."},
                status=status.HTTP_403_FORBIDDEN,
            )
        org = getattr(request.user, "organization", None)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_400_BAD_REQUEST)

        serializer = MatchManualCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        match = serializer.save()
        log_action(
            action="match_manual_create",
            actor=request.user,
            target=match,
            new_state={"status": match.status, "planned_source": match.planned_source},
        )
        return Response(MatchSerializer(match, context={"request": request}).data, status=status.HTTP_201_CREATED)


class MatchAttachUploadView(APIView):
    """POST /api/matches/<pk>/attach-upload/ — attach a video to an existing draft/scheduled match.
    Converts it to an uploaded match ready for analysis."""

    def post(self, request, pk):
        if not user_has_permission(request.user, "matches.create"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if match.status not in (Match.Status.DRAFT, Match.Status.SCHEDULED):
            return Response(
                {"detail": "Can only attach uploads to draft or scheduled matches."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        video = request.FILES.get("video")
        if not video:
            return Response({"detail": "No video file provided."}, status=status.HTTP_400_BAD_REQUEST)

        from apps.subscriptions.services.subscription_service import can_upload, increment_usage
        from apps.matches.services.match_lifecycle_service import attach_upload as do_attach
        org = getattr(request.user, "organization", None)
        allowed, reason, usage_info = can_upload(org)
        if not allowed:
            return Response(
                {"detail": reason, "code": "upload_limit_reached", "usage": usage_info},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            do_attach(
                match, video,
                title=request.data.get("title"),
                description=request.data.get("description"),
            )
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        increment_usage(org)

        log_action(
            action="match_attach_upload",
            actor=request.user,
            target=match,
            new_state={"status": match.status, "source_type": match.source_type},
        )
        return Response(MatchSerializer(match, context={"request": request}).data)


class MatchListDraftView(generics.ListAPIView):
    """GET /api/matches/available/ — list draft/scheduled matches that can receive
    an upload or live session. Used by the upload and live selectors."""

    serializer_class = MatchSerializer

    def get_queryset(self):
        qs = _org_match_queryset(self.request.user)
        return qs.filter(status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED])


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

        # Non-admin users can only edit matches they created
        if not is_org_admin(request.user) and not is_system_owner(request.user):
            if match.uploaded_by_id != request.user.pk:
                return Response(
                    {"detail": "You can only edit matches you created."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        serializer = MatchUpdateSerializer(match, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(MatchSerializer(match).data)


class MatchDeleteView(APIView):
    """DELETE /api/matches/<pk>/delete/ — enforces V1 delete policy."""

    def delete(self, request, pk):
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        # Analysts (non-admin) can only delete matches they uploaded
        if not is_org_admin(request.user) and not is_system_owner(request.user):
            if match.uploaded_by_id != request.user.pk:
                return Response(
                    {"detail": "You can only delete matches you uploaded."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        if match.analysis_jobs.filter(status__in=["pending", "running"]).exists():
            return Response(
                {"detail": "Cannot delete while analysis is running."},
                status=status.HTTP_409_CONFLICT,
            )

        # Enforce V1 delete policy
        if not can_hard_delete_temporary(request.user, match):
            # Finalized records can only be archived (not hard-deleted) unless System Owner
            if can_archive_match(request.user, match):
                match.is_archived = True
                match.save(update_fields=["is_archived"])
                log_action(
                    action="match_archive",
                    actor=request.user,
                    target=match,
                    new_state={"is_archived": True},
                    metadata={"reason": "auto_archive_on_delete_attempt"},
                )
                return Response({"detail": "Match archived (finalized records cannot be hard-deleted)."})
            return Response(
                {"detail": "This match cannot be deleted. Only temporary/unsynced matches can be removed."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Capture info before deletion for audit
        match_info = {"id": match.pk, "title": match.title, "status": match.status, "source_type": match.source_type}

        # If this match has a linked live session, clean it up too
        if match.source_type == "live":
            session = getattr(match, "live_session_obj", None) or (
                match.live_session if match.live_session_id else None
            )
            if session:
                from apps.live_mode.services.storage_service import delete_session as svc_delete_session
                session.match = None
                session.save(update_fields=["match"])
                svc_delete_session(session)

        services.delete_match(match)
        log_action(
            action="match_delete",
            actor=request.user,
            organization=getattr(request.user, "organization", None),
            target_type="Match",
            target_id=match_info["id"],
            target_label=match_info["title"],
            old_state=match_info,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class MatchImportLiveView(APIView):
    """POST /api/matches/<pk>/import-live/ — import or re-sync live data."""

    def post(self, request, pk):
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        from services.post_live_import import import_post_live_to_match, ImportError as ImportErr

        try:
            match = import_post_live_to_match(match.pk, request.user)
        except ImportErr as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        log_action(
            action="match_sync",
            actor=request.user,
            target=match,
            new_state={
                "live_import_status": match.live_import_status,
                "goals_home": match.goals_home,
                "goals_away": match.goals_away,
            },
        )
        return Response(MatchSerializer(match, context={"request": request}).data)


# ─── Match Visibility / Publication ──────────────────────────────────


class MatchPublishView(APIView):
    """PATCH /api/matches/<pk>/publish/ — change match visibility and publication settings."""

    def patch(self, request, pk):
        from .services.publication_service import user_can_publish, update_publication

        if not user_can_publish(request.user):
            return Response({"detail": "Only Organization Admins can change match visibility."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        # Collect only provided fields
        kwargs = {}
        if "visibility" in request.data:
            kwargs["visibility"] = request.data["visibility"]
        if "video_is_public" in request.data:
            kwargs["video_is_public"] = request.data["video_is_public"]
        if "scheduled_kickoff" in request.data:
            kwargs["scheduled_kickoff"] = request.data["scheduled_kickoff"]

        old_state = {"visibility": match.visibility, "video_is_public": match.video_is_public}

        try:
            update_publication(match, **kwargs)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        log_action(
            action="match_visibility_change",
            actor=request.user,
            target=match,
            old_state=old_state,
            new_state={"visibility": match.visibility, "video_is_public": match.video_is_public},
        )
        return Response(MatchSerializer(match, context={"request": request}).data)


# ─── Match Archive / Restore ────────────────────────────────────────


class MatchArchiveView(APIView):
    """POST /api/matches/<pk>/archive/ — soft-archive a match."""

    def post(self, request, pk):
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_archive_match(request.user, match):
            return Response({"detail": "You cannot archive this match."}, status=status.HTTP_403_FORBIDDEN)

        match.is_archived = True
        match.save(update_fields=["is_archived"])
        log_action(
            action="match_archive",
            actor=request.user,
            target=match,
            old_state={"is_archived": False},
            new_state={"is_archived": True},
        )
        return Response({"detail": "Match archived."})


class MatchRestoreView(APIView):
    """POST /api/matches/<pk>/restore/ — restore an archived match."""

    def post(self, request, pk):
        if not can_archive_match(request.user, Match.objects.get(pk=pk)):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = Match.objects.get(pk=pk, organization=get_user_organization(request.user))
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        match.is_archived = False
        match.save(update_fields=["is_archived"])
        log_action(
            action="match_restore",
            actor=request.user,
            target=match,
            old_state={"is_archived": True},
            new_state={"is_archived": False},
        )
        return Response(MatchSerializer(match, context={"request": request}).data)


# ─── Match Events (Unified) ─────────────────────────────────────────


class MatchEventListCreateView(APIView):
    """GET/POST /api/matches/<pk>/events/ — unified match event system."""

    def get(self, request, pk):
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        events = match.events.select_related("team").order_by("offset_seconds", "created_at")
        return Response(MatchEventSerializer(events, many=True).data)

    def post(self, request, pk):
        if not user_has_permission(request.user, "live.events") and not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = MatchEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(match=match, created_by=request.user, source="manual")
        return Response(serializer.data, status=status.HTTP_201_CREATED)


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
        if not can_create_team(request.user):
            return Response(
                {"detail": "Only organization admins can create teams."},
                status=status.HTTP_403_FORBIDDEN,
            )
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

        # Include manager assignments for this team
        from apps.roles_permissions.models import TeamManagerAssignment
        managers = TeamManagerAssignment.objects.filter(team=team).select_related("user")
        team_data["managers"] = [
            {"id": m.id, "user_id": m.user_id, "username": m.user.username}
            for m in managers
        ]
        # Include whether the current user can manage this team
        team_data["can_manage"] = can_manage_team(request.user, team)
        return Response(team_data)

    def patch(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        # Only org admin, system owner, or assigned team manager can edit
        if not can_manage_team(request.user, team):
            return Response(
                {"detail": "You do not have permission to edit this team."},
                status=status.HTTP_403_FORBIDDEN,
            )
        ser = TeamWriteSerializer(team, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(TeamSerializer(team, context={"request": request}).data)

    def delete(self, request, pk):
        team = self._get_team(request, pk)
        if not team:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        if not can_delete_team(request.user, team):
            return Response(
                {"detail": "You do not have permission to delete this team."},
                status=status.HTTP_403_FORBIDDEN,
            )
        team_info = {"id": team.pk, "name": team.name}
        # Clean up logo file before deleting
        delete_file_field(team, "logo")
        team.delete()
        log_action(
            action="team_delete",
            actor=request.user,
            target_type="Team",
            target_id=team_info["id"],
            target_label=team_info["name"],
            organization=get_user_organization(request.user),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Team Logo ───────────────────────────────────────────────────────


class TeamAnalyticsView(APIView):
    """
    GET /api/teams/<pk>/analytics/
    Compute team stats from all matches linked to this team (upload + live).
    """

    def get(self, request, pk):
        try:
            team = _org_team_queryset(request.user).get(pk=pk)
        except Team.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        from apps.analysis.models import AnalysisJob
        from apps.live_mode.models import LiveSession, LiveMatchEvent, LiveIncident

        entries = []
        assign_qs = MatchTeamAssignment.objects.filter(team=team).select_related("match")

        for a in assign_qs:
            m = a.match

            # Find opponent
            opp_assign = MatchTeamAssignment.objects.filter(match=m).exclude(team=team).select_related("team").first()
            opponent_name = opp_assign.team.name if opp_assign else (
                m.team_2_name if a.slot == 1 else m.team_1_name
            ) or "Unknown"

            entry = {
                "match_id": m.pk,
                "live_session_id": None,
                "title": m.title or f"vs {opponent_name}",
                "opponent": opponent_name,
                "date": m.created_at.isoformat(),
                "role": "home" if a.slot == 1 else "away",
                "source_type": m.source_type or "upload",
                "status": m.status,
                "goals_scored": 0,
                "goals_conceded": 0,
                "yellow_cards": 0,
                "red_cards": 0,
                "result": None,
                "has_events": False,
            }

            # For live matches, pull real event data from the LiveSession
            ls = getattr(m, "live_session_obj", None) or (
                m.live_session if m.live_session_id else None
            )
            if ls:
                entry["live_session_id"] = ls.pk
                events = LiveMatchEvent.objects.filter(live_session=ls)
                team_goals = events.filter(team=team, event_type="goal").count()
                opp_goals = events.filter(event_type="goal").exclude(team=team).count()
                team_yc = events.filter(team=team, event_type="yellow_card").count()
                team_rc = events.filter(team=team, event_type="red_card").count()
                has_ft = events.filter(event_type="full_time").exists()
                has_events = events.exists()

                entry["goals_scored"] = team_goals
                entry["goals_conceded"] = opp_goals
                entry["yellow_cards"] = team_yc
                entry["red_cards"] = team_rc
                entry["has_events"] = has_events

                if has_ft and has_events:
                    if team_goals > opp_goals:
                        entry["result"] = "W"
                    elif team_goals < opp_goals:
                        entry["result"] = "L"
                    else:
                        entry["result"] = "D"

            entries.append(entry)

        entries.sort(key=lambda e: e["date"], reverse=True)

        upload_count = sum(1 for e in entries if e["source_type"] == "upload")
        live_count = sum(1 for e in entries if e["source_type"] == "live")

        totals = {
            "played": 0, "wins": 0, "draws": 0, "losses": 0,
            "goals_scored": 0, "goals_conceded": 0,
            "yellow_cards": 0, "red_cards": 0,
            "upload_count": upload_count,
            "live_count": live_count,
        }

        form = []
        form_detail = []

        for e in entries:
            totals["played"] += 1
            totals["goals_scored"] += e["goals_scored"]
            totals["goals_conceded"] += e["goals_conceded"]
            totals["yellow_cards"] += e["yellow_cards"]
            totals["red_cards"] += e["red_cards"]

            if e["result"] == "W":
                totals["wins"] += 1
            elif e["result"] == "L":
                totals["losses"] += 1
            elif e["result"] == "D":
                totals["draws"] += 1

            if e["result"] and len(form) < 5:
                form.append(e["result"])
                form_detail.append({
                    "result": e["result"],
                    "opponent": e["opponent"],
                    "goals_scored": e["goals_scored"],
                    "goals_conceded": e["goals_conceded"],
                    "match_id": e.get("match_id"),
                    "live_session_id": e.get("live_session_id"),
                    "source_type": e["source_type"],
                })

        played = totals["played"] or 1
        avg_cards = round((totals["yellow_cards"] + totals["red_cards"]) / played, 1)

        return Response({
            "team_id": team.pk,
            "team_name": team.name,
            "overview": totals,
            "form": form,
            "form_detail": form_detail,
            "avg_cards_per_match": avg_cards,
            "matches": entries,
        })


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

        if not can_manage_team(request.user, team):
            return Response({"detail": "You do not have permission to modify this team."}, status=status.HTTP_403_FORBIDDEN)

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

        if not can_manage_team(request.user, team):
            return Response({"detail": "You do not have permission to modify this team."}, status=status.HTTP_403_FORBIDDEN)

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

        if not can_manage_team(request.user, team):
            return Response({"detail": "You do not have permission to modify this team."}, status=status.HTTP_403_FORBIDDEN)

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

        team = player.team
        if not can_manage_team(request.user, team):
            return Response({"detail": "You do not have permission to modify this team."}, status=status.HTTP_403_FORBIDDEN)

        ser = RosterPlayerSerializer(player, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)

    def delete(self, request, team_pk, pk):
        player = self._get_player(request, team_pk, pk)
        if not player:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        team = player.team
        if not can_manage_team(request.user, team):
            return Response({"detail": "You do not have permission to modify this team."}, status=status.HTTP_403_FORBIDDEN)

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
