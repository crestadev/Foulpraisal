from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db.models import Count, Q, Max
import os
from apps.roles_permissions.permissions import OrgAccessActive
from apps.roles_permissions.utils import user_has_permission, get_user_organization
from apps.roles_permissions.permission_service import (
    can_hard_delete_temporary,
    can_archive_match, can_delete_team, can_manage_team, can_create_team,
    is_org_admin, is_system_owner, is_analyst, is_team_manager,
    is_competition_manager, is_referee, get_assigned_match_ids,
    is_match_finalized,
)
from services.audit import log_action
from services.storage import delete_file_field
from .models import (
    Match,
    MatchEvent,
    PlayerLabel,
    Team,
    RosterPlayer,
    MatchTeamAssignment,
    MatchPlayerAssignment,
)
from .serializers import (
    MatchSerializer,
    MatchListSerializer,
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


def _org_match_queryset(user, *, scope="all", lightweight=False):
    """
    Return Match queryset scoped by role + assignment.

    Authority comes ONLY from: role + scope + workflow_state.
    No uploaded_by / creator fallbacks.

    scope values:
      "all"      — default; apply role-based visibility
      "mine"     — only matches created by the user
      "org"      — org_only/public matches (for org-wide browsing)
      "assigned" — only matches explicitly assigned to the user

    lightweight:
      True — skip heavy prefetches (player_labels, player_assignments)
             for list views that don't need them
    """
    org = get_user_organization(user)
    prefetches = [
        "analysis_jobs",
        "team_assignments__team",
    ]
    if not lightweight:
        prefetches += [
            "player_labels",
            "player_assignments__roster_player",
        ]
    qs = Match.objects.select_related("uploaded_by").prefetch_related(*prefetches)
    if getattr(user, "is_system_owner", False) and not org:
        return qs  # system owner without org sees all

    if not org:
        return qs.none()  # no org = no access

    qs = qs.filter(organization=org)

    # If user lacks matches.view entirely, no access
    if not user_has_permission(user, "matches.view"):
        return qs.none()

    # For "org" scope, all org members can browse org_only/public matches
    if scope == "org":
        qs = qs.filter(visibility__in=["org_only", "public"], is_archived=False)
        # Analysts only see completed org matches (not processing/draft)
        if is_analyst(user):
            qs = qs.filter(status__in=["completed", "finalized", "published"])
        return qs

    # For "mine" scope, return matches the user created + assigned (for analyst)
    if scope == "mine":
        if is_analyst(user):
            assigned_ids = get_assigned_match_ids(user)
            return qs.filter(Q(uploaded_by=user) | Q(pk__in=assigned_ids), is_archived=False)
        return qs.filter(uploaded_by=user, is_archived=False)

    # Role-based visibility (no uploaded_by fallbacks)
    if is_org_admin(user) or is_system_owner(user):
        pass  # unrestricted within org
    elif is_competition_manager(user):
        # CM only sees fixtures they created
        qs = qs.filter(uploaded_by=user)
    elif is_team_manager(user):
        # Only org_only/public matches involving assigned teams (no private)
        from apps.roles_permissions.models import TeamManagerAssignment
        managed_ids = set(
            TeamManagerAssignment.objects.filter(user=user)
            .values_list("team_id", flat=True)
        )
        if managed_ids:
            from apps.matches.models import MatchTeamAssignment as MTA
            match_ids = set(MTA.objects.filter(team_id__in=managed_ids).values_list("match_id", flat=True))
            qs = qs.filter(pk__in=match_ids, visibility__in=["org_only", "public"])
        else:
            qs = qs.none()
    elif is_analyst(user):
        # Assigned matches + matches they created (unless scope=assigned)
        assigned_ids = get_assigned_match_ids(user)
        if scope == "assigned":
            qs = qs.filter(pk__in=assigned_ids)
        else:
            qs = qs.filter(Q(pk__in=assigned_ids) | Q(uploaded_by=user))
    elif is_referee(user):
        # Only assigned matches
        assigned_ids = get_assigned_match_ids(user)
        qs = qs.filter(pk__in=assigned_ids)
    else:
        qs = qs.none()

    return qs.filter(is_archived=False)


def _org_team_queryset(user):
    """Return Team queryset scoped to the user's organization. No creator fallbacks."""
    org = get_user_organization(user)
    qs = Team.objects.prefetch_related("roster_players")
    if getattr(user, "is_system_owner", False) and not org:
        return qs.all()
    if org:
        return qs.filter(organization=org)
    return qs.none()


class DashboardSummaryView(APIView):
    """Return aggregate counts for the dashboard — scoped by organization."""
    permission_classes = [OrgAccessActive]

    def get(self, request):
        if not user_has_permission(request.user, "dashboard.view"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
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
            # Workflow state counts
            wf_draft=Count("id", filter=Q(workflow_state="draft")),
            wf_scheduled=Count("id", filter=Q(workflow_state="scheduled")),
            wf_live=Count("id", filter=Q(workflow_state="live")),
            wf_review=Count("id", filter=Q(workflow_state="review")),
            wf_finalized=Count("id", filter=Q(workflow_state="finalized")),
            wf_published=Count("id", filter=Q(workflow_state="published")),
        )
        counts["teams"] = _org_team_queryset(user).count()
        return Response(counts)


class MatchListView(generics.ListAPIView):
    """List matches — scoped to the user's organization + visibility rules.

    Query params:
      scope  — "all" (default), "mine", "org"
    """
    permission_classes = [OrgAccessActive]
    serializer_class = MatchListSerializer

    def get_queryset(self):
        scope = self.request.query_params.get("scope", "all")
        if scope not in ("all", "mine", "org", "assigned"):
            scope = "all"
        qs = _org_match_queryset(self.request.user, scope=scope, lightweight=True)
        # Annotate assignment counts to avoid N+1
        qs = qs.annotate(
            assigned_official_count=Count("referee_assignments", distinct=True),
            assigned_analyst_count=Count("analyst_assignments", distinct=True),
        )
        # Optional: filter by status (comma-separated)
        status_param = self.request.query_params.get("status")
        if status_param:
            statuses = [s.strip() for s in status_param.split(",") if s.strip()]
            if statuses:
                qs = qs.filter(status__in=statuses)
        # Optional: filter by team IDs (comma-separated)
        team_ids_param = self.request.query_params.get("team_ids")
        if team_ids_param:
            try:
                tid_list = [int(x) for x in team_ids_param.split(",") if x.strip()]
                if tid_list:
                    match_ids = MatchTeamAssignment.objects.filter(
                        team_id__in=tid_list
                    ).values_list("match_id", flat=True)
                    qs = qs.filter(pk__in=match_ids)
            except (ValueError, TypeError):
                pass
        # Optional: limit results
        limit_param = self.request.query_params.get("limit")
        if limit_param:
            try:
                limit = int(limit_param)
                if 0 < limit <= 100:
                    qs = qs[:limit]
            except (ValueError, TypeError):
                pass
        return qs

    @property
    def paginator(self):
        """Disable pagination — frontend does client-side filtering, sorting & pagination."""
        return None

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["is_list"] = True

        # Pre-compute live event summaries in bulk to avoid N+1 per match
        qs = self.get_queryset()
        # Force evaluate to a list if it's a queryset (may already be sliced)
        try:
            matches_list = list(qs)
        except TypeError:
            matches_list = qs if isinstance(qs, list) else list(qs)

        live_session_ids = []
        match_session_map = {}  # match_id -> session_id
        for m in matches_list:
            if m.source_type != "live":
                continue
            ls = None
            if m.live_session_id:
                ls = m.live_session
            elif hasattr(m, "live_session_obj") and m.live_session_obj:
                ls = m.live_session_obj
            if ls:
                live_session_ids.append(ls.pk)
                match_session_map[m.pk] = ls.pk

        if live_session_ids:
            from apps.live_mode.models import LiveMatchEvent
            from django.db.models import Case, When, Value, IntegerField, Sum
            event_agg = (
                LiveMatchEvent.objects
                .filter(live_session_id__in=live_session_ids)
                .values("live_session_id")
                .annotate(
                    goals=Sum(Case(When(event_type="goal", then=1), default=0, output_field=IntegerField())),
                    yellow_cards=Sum(Case(When(event_type="yellow_card", then=1), default=0, output_field=IntegerField())),
                    red_cards=Sum(Case(When(event_type="red_card", then=1), default=0, output_field=IntegerField())),
                    has_full_time=Sum(Case(When(event_type="full_time", then=1), default=0, output_field=IntegerField())),
                )
            )
            session_summaries = {
                row["live_session_id"]: {
                    "goals": row["goals"],
                    "yellow_cards": row["yellow_cards"],
                    "red_cards": row["red_cards"],
                    "has_full_time": row["has_full_time"] > 0,
                }
                for row in event_agg
            }
            # Build match_id -> summary map
            ctx["live_event_summaries"] = {
                mid: session_summaries.get(sid)
                for mid, sid in match_session_map.items()
            }
        else:
            ctx["live_event_summaries"] = {}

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
    Org Admin, Competition Manager, or Analyst can create matches."""
    permission_classes = [OrgAccessActive]

    def post(self, request):
        if not (is_org_admin(request.user) or is_system_owner(request.user) or is_competition_manager(request.user) or is_analyst(request.user)):
            return Response(
                {"detail": "Only organization admins, competition managers, and analysts can create matches."},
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
    permission_classes = [OrgAccessActive]

    def post(self, request, pk):
        has_create = user_has_permission(request.user, "matches.create")
        # Also allow assigned analysts or the match creator to upload
        analyst_assigned = (
            is_analyst(request.user)
            and pk in get_assigned_match_ids(request.user)
        )
        if not has_create and not analyst_assigned:
            # Check if user is the match creator (analysts creating drafts)
            # Use direct query since _org_match_queryset filters by assignment
            org = get_user_organization(request.user)
            is_creator = org and Match.objects.filter(
                pk=pk, organization=org, uploaded_by=request.user
            ).exists()
            if not is_creator:
                return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        # Load the match — use org-scoped direct query to avoid assignment filtering
        org = get_user_organization(request.user)
        try:
            match = Match.objects.get(pk=pk, organization=org)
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

        from apps.matches.validators import validate_video_file
        try:
            validate_video_file(video)
        except Exception as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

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
    permission_classes = [OrgAccessActive]
    serializer_class = MatchSerializer

    def get_queryset(self):
        qs = _org_match_queryset(self.request.user)
        return qs.filter(status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED])


class MatchDetailView(generics.RetrieveAPIView):
    """Retrieve a single match — scoped by organization.
    Returns 403 for officials/analysts who aren't assigned, 404 for truly missing."""
    permission_classes = [OrgAccessActive]
    serializer_class = MatchSerializer

    def get_queryset(self):
        return _org_match_queryset(self.request.user)

    def retrieve(self, request, *args, **kwargs):
        try:
            return super().retrieve(request, *args, **kwargs)
        except Exception:
            # If not in queryset, check if it's an org-visible match the user can read
            user = request.user
            org = get_user_organization(user)
            pk = kwargs.get("pk") or self.kwargs.get("pk")
            if org:
                try:
                    m = Match.objects.get(pk=pk, organization=org)
                except Match.DoesNotExist:
                    m = None
                if m:
                    # Team managers can only VIEW org_only/public matches of their teams
                    if is_team_manager(user) and m.visibility in ("org_only", "public"):
                        from apps.roles_permissions.models import TeamManagerAssignment
                        from apps.matches.models import MatchTeamAssignment as MTA
                        managed_ids = set(TeamManagerAssignment.objects.filter(user=user).values_list("team_id", flat=True))
                        team_match_ids = set(MTA.objects.filter(team_id__in=managed_ids).values_list("match_id", flat=True))
                        if m.pk in team_match_ids:
                            serializer = self.get_serializer(m)
                            return Response(serializer.data)
                    if is_team_manager(user):
                        return Response(
                            {"detail": "This match is not available to you.", "code": "not_assigned"},
                            status=status.HTTP_403_FORBIDDEN,
                        )
                    # Analysts can VIEW completed org_only/public matches (read-only)
                    if is_analyst(user) and m.visibility in ("org_only", "public") and m.status in ("completed", "finalized", "published"):
                        serializer = self.get_serializer(m)
                        return Response(serializer.data)
                    # Referees can VIEW any org_only/public matches (read-only)
                    if is_referee(user) and m.visibility in ("org_only", "public"):
                        serializer = self.get_serializer(m)
                        return Response(serializer.data)
                    if is_referee(user) or is_analyst(user):
                        return Response(
                            {"detail": "You are not assigned to this fixture.", "code": "not_assigned", "match_title": m.title or ""},
                            status=status.HTTP_403_FORBIDDEN,
                        )
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)


class MatchUpdateView(APIView):
    """PATCH /api/matches/<pk>/update/ — role-based update (no creator authority)."""
    permission_classes = [OrgAccessActive]

    def patch(self, request, pk):
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        # Finalized/published matches cannot be casually edited
        if is_match_finalized(match):
            return Response(
                {"detail": "Finalized matches cannot be edited. Transition back to review first."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Authority: only org_admin or competition_manager can edit matches
        if not is_org_admin(request.user) and not is_system_owner(request.user) and not is_competition_manager(request.user):
            return Response(
                {"detail": "Only admins and competition managers can edit matches."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = MatchUpdateSerializer(match, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(MatchSerializer(match, context={"request": request}).data)


class MatchDeleteView(APIView):
    """DELETE /api/matches/<pk>/delete/ — role-based delete. No creator authority."""
    permission_classes = [OrgAccessActive]

    def delete(self, request, pk):
        if not user_has_permission(request.user, "matches.delete"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        # Finalized/published matches cannot be deleted — only archived by org_admin
        if is_match_finalized(match) and not is_system_owner(request.user):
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
                {"detail": "Finalized matches cannot be deleted."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Authority: org_admin/system_owner always, CM own drafts only, analyst own drafts only
        is_cm_own_draft = (
            is_competition_manager(request.user)
            and match.uploaded_by_id == request.user.id
            and match.status == Match.Status.DRAFT
        )
        is_analyst_own_draft = (
            is_analyst(request.user)
            and match.uploaded_by_id == request.user.id
            and match.status == Match.Status.DRAFT
        )
        if not is_org_admin(request.user) and not is_system_owner(request.user) and not is_cm_own_draft and not is_analyst_own_draft:
            return Response(
                {"detail": "Only admins and competition managers can delete matches."},
                status=status.HTTP_403_FORBIDDEN,
            )

        running_jobs = match.analysis_jobs.filter(status__in=["pending", "running"])
        if running_jobs.exists():
            # Org admins and system owners can force-cancel and proceed
            if is_org_admin(request.user) or is_system_owner(request.user):
                running_jobs.update(status="failed")
            else:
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
        return Response(
            {"detail": f"Match '{match_info['title']}' (ID {match_info['id']}) has been permanently deleted."},
            status=status.HTTP_200_OK,
        )


class MatchImportLiveView(APIView):
    """POST /api/matches/<pk>/import-live/ — import or re-sync live data."""
    permission_classes = [OrgAccessActive]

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
    permission_classes = [OrgAccessActive]

    def patch(self, request, pk):
        from .services.publication_service import user_can_publish, update_publication

        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if not user_can_publish(request.user, match):
            return Response({"detail": "Only Organization Admins can change match visibility."}, status=status.HTTP_403_FORBIDDEN)

        # Competition Managers can only set private or org_only
        if is_competition_manager(request.user) and request.data.get("visibility") == "public":
            return Response(
                {"detail": "Competition Managers cannot set visibility to public. Use a publication request instead."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Collect only provided fields
        kwargs = {}
        if "visibility" in request.data:
            kwargs["visibility"] = request.data["visibility"]
        if "video_is_public" in request.data:
            kwargs["video_is_public"] = request.data["video_is_public"]
        if "ai_annotated_video_is_public" in request.data:
            kwargs["ai_annotated_video_is_public"] = request.data["ai_annotated_video_is_public"]
        if "ai_stats_is_public" in request.data:
            kwargs["ai_stats_is_public"] = request.data["ai_stats_is_public"]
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
    permission_classes = [OrgAccessActive]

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
    permission_classes = [OrgAccessActive]

    def post(self, request, pk):
        org = get_user_organization(request.user)
        try:
            match = Match.objects.get(pk=pk, organization=org, is_archived=True)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_archive_match(request.user, match):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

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
    permission_classes = [OrgAccessActive]

    def get(self, request, pk):
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        from apps.matches.services.match_event_service import list_match_events
        events = list_match_events(match)
        return Response(MatchEventSerializer(events, many=True).data)

    def post(self, request, pk):
        if not user_has_permission(request.user, "live.events") and not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            match = _org_match_queryset(request.user).get(pk=pk)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        from apps.matches.services.match_event_service import create_event, EventValidationError
        from apps.matches.serializers import MatchEventWriteSerializer

        write_ser = MatchEventWriteSerializer(data=request.data)
        write_ser.is_valid(raise_exception=True)
        d = write_ser.validated_data

        # Determine source based on match type
        if match.source_type == "upload":
            source = "upload_manual"
        elif match.source_type == "live":
            source = "live_manual"
        else:
            source = "manual"

        try:
            event = create_event(
                match=match,
                event_type=d["event_type"],
                offset_seconds=d.get("offset_seconds"),
                match_minute=d.get("match_minute"),
                team=d.get("team"),
                primary_player_name=d.get("primary_player_name", ""),
                secondary_player_name=d.get("secondary_player_name", ""),
                note=d.get("note", ""),
                source=source,
                status=d.get("status", "confirmed"),
                created_by=request.user,
            )
        except EventValidationError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(MatchEventSerializer(event).data, status=status.HTTP_201_CREATED)


class MatchEventDetailView(APIView):
    """PATCH/DELETE /api/matches/<match_pk>/events/<pk>/ — update/delete a single event."""
    permission_classes = [OrgAccessActive]

    def _get_event(self, request, match_pk, pk):
        try:
            match = _org_match_queryset(request.user).get(pk=match_pk)
        except Match.DoesNotExist:
            return None, None
        try:
            event = match.events.get(pk=pk)
        except MatchEvent.DoesNotExist:
            return match, None
        return match, event

    def patch(self, request, match_pk, pk):
        if not user_has_permission(request.user, "live.events") and not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        match, event = self._get_event(request, match_pk, pk)
        if match is None:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
        if event is None:
            return Response({"detail": "Event not found."}, status=status.HTTP_404_NOT_FOUND)

        from apps.matches.services.match_event_service import update_event, EventValidationError
        from apps.matches.serializers import MatchEventWriteSerializer

        write_ser = MatchEventWriteSerializer(data=request.data, partial=True)
        write_ser.is_valid(raise_exception=True)

        try:
            event = update_event(event, **write_ser.validated_data)
        except EventValidationError as e:
            return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(MatchEventSerializer(event).data)

    def delete(self, request, match_pk, pk):
        if not user_has_permission(request.user, "live.events") and not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        match, event = self._get_event(request, match_pk, pk)
        if match is None:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
        if event is None:
            return Response({"detail": "Event not found."}, status=status.HTTP_404_NOT_FOUND)

        from apps.matches.services.match_event_service import hide_event
        hide_event(event)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Player Labels ──────────────────────────────────────────────────


class PlayerLabelListCreateView(APIView):
    """
    GET  /api/matches/<pk>/labels/ — list labels for a match
    POST /api/matches/<pk>/labels/ — bulk create/update labels
    """
    permission_classes = [OrgAccessActive]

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


from .services.team_analytics_service import (
    compute_team_analytics as _compute_team_analytics,
    compute_bulk_team_analytics as _compute_bulk_team_analytics,
    build_opponent_map as _build_opponent_map,
)


# ─── Team Logo ───────────────────────────────────────────────────────


class TeamListCreateView(APIView):
    """
    GET  /api/teams/         — list teams with match stats
    POST /api/teams/         — create a new team

    Query params:
      ids  — comma-separated team IDs to filter (e.g. ?ids=1,2,3)
    """
    permission_classes = [OrgAccessActive]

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
        # Optional: filter to specific team IDs
        ids_param = request.query_params.get("ids")
        if ids_param:
            try:
                id_list = [int(x) for x in ids_param.split(",") if x.strip()]
                if id_list:
                    teams = teams.filter(pk__in=id_list)
            except (ValueError, TypeError):
                pass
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
    permission_classes = [OrgAccessActive]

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


class TeamAnalyticsView(APIView):
    """
    GET /api/teams/<pk>/analytics/
    Compute team stats from all matches linked to this team (upload + live).
    """
    permission_classes = [OrgAccessActive]

    def get(self, request, pk):
        try:
            team = _org_team_queryset(request.user).get(pk=pk)
        except Team.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(_compute_team_analytics(team))


class TeamBulkAnalyticsView(APIView):
    """
    GET /api/teams/analytics/bulk/?ids=1,2,3
    Compute analytics for multiple teams in a single request.
    """
    permission_classes = [OrgAccessActive]

    def get(self, request):
        ids_param = request.query_params.get("ids", "")
        try:
            id_list = [int(x) for x in ids_param.split(",") if x.strip()]
        except (ValueError, TypeError):
            return Response({"detail": "Invalid ids parameter."}, status=status.HTTP_400_BAD_REQUEST)
        if not id_list:
            return Response({})
        if len(id_list) > 20:
            return Response({"detail": "Too many teams (max 20)."}, status=status.HTTP_400_BAD_REQUEST)
        teams = _org_team_queryset(request.user).filter(pk__in=id_list)
        result = {}
        # Pre-fetch all data for all teams in bulk to avoid N+1
        team_map = {t.pk: t for t in teams}
        if team_map:
            result = _compute_bulk_team_analytics(list(team_map.values()))
        return Response(result)


class TeamLogoView(APIView):
    """
    POST   /api/teams/<pk>/logo/  — upload or replace team logo
    DELETE /api/teams/<pk>/logo/  — remove team logo
    """
    permission_classes = [OrgAccessActive]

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
    permission_classes = [OrgAccessActive]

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
    permission_classes = [OrgAccessActive]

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
    permission_classes = [OrgAccessActive]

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
        if not user_has_permission(request.user, "matches.update"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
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


# ─── Publication Requests ────────────────────────────────────────────


class PublicationRequestListCreateView(APIView):
    """
    GET  /api/matches/publication-requests/  — list requests (analyst: own, admin: all org)
    POST /api/matches/publication-requests/  — analyst creates request
    """
    permission_classes = [OrgAccessActive]

    def get(self, request):
        from .models import PublicationRequest
        from .serializers import PublicationRequestSerializer
        org = get_user_organization(request.user)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        if is_org_admin(request.user) or is_system_owner(request.user):
            qs = PublicationRequest.objects.filter(organization=org)
        elif is_analyst(request.user) or is_competition_manager(request.user):
            qs = PublicationRequest.objects.filter(requested_by=request.user, organization=org)
        else:
            return Response([], status=status.HTTP_200_OK)
        qs = qs.select_related("match", "requested_by").prefetch_related("match__team_assignments__team")
        return Response(PublicationRequestSerializer(qs, many=True).data)

    def post(self, request):
        from .models import PublicationRequest as PubReq
        from .serializers import PublicationRequestSerializer
        if not (is_analyst(request.user) or is_competition_manager(request.user)):
            return Response(
                {"detail": "Only analysts and competition managers can request publication."},
                status=status.HTTP_403_FORBIDDEN,
            )
        match_id = request.data.get("match")
        reason = request.data.get("reason", "")
        requested_visibility = request.data.get("requested_visibility", "public")
        if requested_visibility not in ("org_only", "public"):
            return Response({"detail": "requested_visibility must be 'org_only' or 'public'."}, status=status.HTTP_400_BAD_REQUEST)
        if not match_id:
            return Response({"detail": "match is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            match = _org_match_queryset(request.user).get(pk=match_id)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
        # Analysts can only request for their own matches
        if is_analyst(request.user) and match.uploaded_by_id != request.user.id:
            return Response(
                {"detail": "You can only request publication for your own matches."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if match.status in ("finalized", "published"):
            return Response(
                {"detail": "This match is already published/finalized."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Prevent duplicate pending requests
        if PubReq.objects.filter(match=match, status="pending").exists():
            return Response(
                {"detail": "A pending request already exists for this match."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        org = get_user_organization(request.user)
        pub_req = PubReq.objects.create(
            match=match,
            requested_by=request.user,
            reason=reason,
            requested_visibility=requested_visibility,
            organization=org,
        )
        return Response(
            PublicationRequestSerializer(pub_req).data,
            status=status.HTTP_201_CREATED,
        )


class PublicationRequestReviewView(APIView):
    """POST /api/matches/publication-requests/<pk>/review/ — admin approves/rejects."""
    permission_classes = [OrgAccessActive]

    def post(self, request, pk):
        from .models import PublicationRequest as PubReq
        from .serializers import PublicationRequestSerializer
        from django.utils import timezone
        if not (is_org_admin(request.user) or is_system_owner(request.user)):
            return Response({"detail": "Only admins can review publication requests."}, status=status.HTTP_403_FORBIDDEN)
        org = get_user_organization(request.user)
        try:
            pub_req = PubReq.objects.get(pk=pk, organization=org)
        except PubReq.DoesNotExist:
            return Response({"detail": "Request not found."}, status=status.HTTP_404_NOT_FOUND)
        action = request.data.get("action")  # "approve" or "reject"
        if action not in ("approve", "reject"):
            return Response({"detail": "action must be 'approve' or 'reject'."}, status=status.HTTP_400_BAD_REQUEST)
        pub_req.status = "approved" if action == "approve" else "rejected"
        pub_req.reviewed_by = request.user
        pub_req.reviewed_at = timezone.now()
        pub_req.save(update_fields=["status", "reviewed_by", "reviewed_at"])
        # If approved, set match visibility to what was requested
        if action == "approve":
            pub_req.match.visibility = pub_req.requested_visibility or "public"
            pub_req.match.save(update_fields=["visibility"])
        return Response(PublicationRequestSerializer(pub_req).data)


class PublicationRequestCountView(APIView):
    """GET /api/matches/publication-requests/count/ — pending count for admin badge."""
    permission_classes = [OrgAccessActive]

    def get(self, request):
        from .models import PublicationRequest
        org = get_user_organization(request.user)
        if not org:
            return Response({"count": 0})
        count = PublicationRequest.objects.filter(organization=org, status="pending").count()
        return Response({"count": count})
