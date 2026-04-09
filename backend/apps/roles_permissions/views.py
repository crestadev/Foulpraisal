"""
V2 Roles & Assignments API views.
Handles role listing, all assignment types (team, analyst, official), and workflow transitions.
"""
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from django.shortcuts import get_object_or_404

from .models import (
    Role, TeamManagerAssignment, AnalystAssignment, RefereeAssignment,
)
from .serializers import (
    RoleListSerializer,
    TeamManagerAssignmentSerializer,
    AnalystAssignmentSerializer,
    RefereeAssignmentSerializer,
)
from .permissions import CanManageMembers, CanManageAssignments
from .permission_service import (
    is_system_owner, is_org_admin, is_competition_manager, is_team_manager,
    get_managed_team_ids, get_assigned_match_ids,
    can_transition_workflow, get_match_workflow, can_finalize_match,
)
from .role_constants import (
    TEAM_MANAGER, ANALYST, REFEREE,
    WORKFLOW_STATES, WORKFLOW_TRANSITIONS,
)
from .utils import get_user_organization


class AvailableRolesView(APIView):
    """GET /api/roles/ — list assignable (non-system) roles."""
    permission_classes = [CanManageAssignments]

    def get(self, request):
        roles = Role.objects.filter(is_system_role=False)
        return Response(RoleListSerializer(roles, many=True).data)


# ══════════════════════════════════════════════════════════════════════
# TEAM MANAGER ASSIGNMENTS
# ══════════════════════════════════════════════════════════════════════

class TeamManagerAssignmentListCreateView(APIView):
    """
    GET  /api/roles/team-assignments/   — list all team manager assignments in org
    POST /api/roles/team-assignments/   — assign a team to a team manager
    """
    permission_classes = [CanManageAssignments]

    def get(self, request):
        org = get_user_organization(request.user)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        qs = TeamManagerAssignment.objects.filter(organization=org).select_related("user", "team")
        return Response(TeamManagerAssignmentSerializer(qs, many=True).data)

    def post(self, request):
        org = get_user_organization(request.user)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_400_BAD_REQUEST)

        user_id = request.data.get("user")
        team_id = request.data.get("team")
        if not user_id or not team_id:
            return Response(
                {"detail": "Both 'user' and 'team' are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.accounts.models import User
        from apps.matches.models import Team
        try:
            target_user = User.objects.get(pk=user_id, organization=org)
        except User.DoesNotExist:
            return Response({"detail": "User not found in this organization."}, status=status.HTTP_404_NOT_FOUND)

        try:
            role_name = target_user.user_role.role.name
        except Exception:
            role_name = None
        if role_name != TEAM_MANAGER:
            return Response(
                {"detail": "User must have the Team Manager role."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            team = Team.objects.get(pk=team_id, organization=org)
        except Team.DoesNotExist:
            return Response({"detail": "Team not found in this organization."}, status=status.HTTP_404_NOT_FOUND)

        assignment, created = TeamManagerAssignment.objects.get_or_create(
            user=target_user, team=team,
            defaults={"organization": org},
        )
        if not created:
            return Response({"detail": "This assignment already exists."}, status=status.HTTP_409_CONFLICT)

        return Response(
            TeamManagerAssignmentSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class TeamManagerAssignmentDeleteView(APIView):
    """DELETE /api/roles/team-assignments/<pk>/ — remove a team manager assignment."""
    permission_classes = [CanManageAssignments]

    def delete(self, request, pk):
        org = get_user_organization(request.user)
        assignment = get_object_or_404(TeamManagerAssignment, pk=pk, organization=org)
        assignment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeamManagersByTeamView(APIView):
    """GET /api/roles/team-assignments/by-team/<team_pk>/ — list managers for a specific team."""
    permission_classes = [CanManageAssignments]

    def get(self, request, team_pk):
        org = get_user_organization(request.user)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        qs = TeamManagerAssignment.objects.filter(
            organization=org, team_id=team_pk
        ).select_related("user", "team")
        return Response(TeamManagerAssignmentSerializer(qs, many=True).data)


class MyManagedTeamsView(APIView):
    """GET /api/roles/my-teams/ — team managers get their assigned team IDs."""

    def get(self, request):
        user = request.user
        team_ids = get_managed_team_ids(user)
        return Response({"managed_team_ids": list(team_ids) if team_ids is not None else None})


# ══════════════════════════════════════════════════════════════════════
# ANALYST ASSIGNMENTS
# ══════════════════════════════════════════════════════════════════════

class AnalystAssignmentListCreateView(APIView):
    """
    GET  /api/roles/analyst-assignments/   — list all analyst→match assignments in org
    POST /api/roles/analyst-assignments/   — assign an analyst to a match
    """
    permission_classes = [CanManageAssignments]

    def get(self, request):
        org = get_user_organization(request.user)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        qs = AnalystAssignment.objects.filter(organization=org).select_related("user", "match")
        # CM only sees assignments for their own fixtures
        if is_competition_manager(request.user) and not is_org_admin(request.user):
            qs = qs.filter(match__uploaded_by=request.user)
        return Response(AnalystAssignmentSerializer(qs, many=True).data)

    def post(self, request):
        org = get_user_organization(request.user)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_400_BAD_REQUEST)

        user_id = request.data.get("user")
        match_id = request.data.get("match")
        if not user_id or not match_id:
            return Response(
                {"detail": "Both 'user' and 'match' are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.accounts.models import User
        from apps.matches.models import Match
        try:
            target_user = User.objects.get(pk=user_id, organization=org)
        except User.DoesNotExist:
            return Response({"detail": "User not found in this organization."}, status=status.HTTP_404_NOT_FOUND)

        try:
            role_name = target_user.user_role.role.name
        except Exception:
            role_name = None
        if role_name != ANALYST:
            return Response(
                {"detail": "User must have the Analyst role."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            match = Match.objects.get(pk=match_id, organization=org)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found in this organization."}, status=status.HTTP_404_NOT_FOUND)

        # CM can only assign to matches they created
        if is_competition_manager(request.user) and not is_org_admin(request.user):
            if match.uploaded_by_id != request.user.id:
                return Response(
                    {"detail": "You can only manage assignments for fixtures you created."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        assignment, created = AnalystAssignment.objects.get_or_create(
            user=target_user, match=match,
            defaults={"organization": org},
        )
        if not created:
            return Response({"detail": "This assignment already exists."}, status=status.HTTP_409_CONFLICT)

        return Response(
            AnalystAssignmentSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class AnalystAssignmentDeleteView(APIView):
    """DELETE /api/roles/analyst-assignments/<pk>/ — remove an analyst assignment."""
    permission_classes = [CanManageAssignments]

    def delete(self, request, pk):
        org = get_user_organization(request.user)
        assignment = get_object_or_404(AnalystAssignment, pk=pk, organization=org)
        # CM can only manage assignments for their own fixtures
        if is_competition_manager(request.user) and not is_org_admin(request.user):
            if assignment.match.uploaded_by_id != request.user.id:
                return Response(
                    {"detail": "You can only manage assignments for fixtures you created."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        assignment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyAssignedMatchesView(APIView):
    """GET /api/roles/my-matches/ — analysts/officials get their assigned match IDs."""

    def get(self, request):
        user = request.user
        match_ids = get_assigned_match_ids(user)
        return Response({"assigned_match_ids": list(match_ids)})


# ══════════════════════════════════════════════════════════════════════
# REFEREE ASSIGNMENTS
# ══════════════════════════════════════════════════════════════════════

class RefereeAssignmentListCreateView(APIView):
    """
    GET  /api/roles/official-assignments/   — list all referee→match assignments in org
    POST /api/roles/official-assignments/   — assign a referee to a match
    """
    permission_classes = [CanManageAssignments]

    def get(self, request):
        org = get_user_organization(request.user)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        qs = RefereeAssignment.objects.filter(organization=org).select_related("user", "match")
        # CM only sees assignments for their own fixtures
        if is_competition_manager(request.user) and not is_org_admin(request.user):
            qs = qs.filter(match__uploaded_by=request.user)
        return Response(RefereeAssignmentSerializer(qs, many=True).data)

    def post(self, request):
        org = get_user_organization(request.user)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_400_BAD_REQUEST)

        user_id = request.data.get("user")
        match_id = request.data.get("match")
        if not user_id or not match_id:
            return Response(
                {"detail": "Both 'user' and 'match' are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.accounts.models import User
        from apps.matches.models import Match
        try:
            target_user = User.objects.get(pk=user_id, organization=org)
        except User.DoesNotExist:
            return Response({"detail": "User not found in this organization."}, status=status.HTTP_404_NOT_FOUND)

        try:
            role_name = target_user.user_role.role.name
        except Exception:
            role_name = None
        if role_name != REFEREE:
            return Response(
                {"detail": "User must have the Referee role."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            match = Match.objects.get(pk=match_id, organization=org)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found in this organization."}, status=status.HTTP_404_NOT_FOUND)

        # CM can only assign to matches they created
        if is_competition_manager(request.user) and not is_org_admin(request.user):
            if match.uploaded_by_id != request.user.id:
                return Response(
                    {"detail": "You can only manage assignments for fixtures you created."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        assignment, created = RefereeAssignment.objects.get_or_create(
            user=target_user, match=match,
            defaults={"organization": org},
        )
        if not created:
            return Response({"detail": "This assignment already exists."}, status=status.HTTP_409_CONFLICT)

        return Response(
            RefereeAssignmentSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class RefereeAssignmentDeleteView(APIView):
    """DELETE /api/roles/official-assignments/<pk>/ — remove a referee assignment."""
    permission_classes = [CanManageAssignments]

    def delete(self, request, pk):
        org = get_user_organization(request.user)
        assignment = get_object_or_404(RefereeAssignment, pk=pk, organization=org)
        # CM can only manage assignments for their own fixtures
        if is_competition_manager(request.user) and not is_org_admin(request.user):
            if assignment.match.uploaded_by_id != request.user.id:
                return Response(
                    {"detail": "You can only manage assignments for fixtures you created."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        assignment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ══════════════════════════════════════════════════════════════════════
# WORKFLOW TRANSITIONS
# ══════════════════════════════════════════════════════════════════════

class MatchWorkflowTransitionView(APIView):
    """POST /api/roles/workflow/<match_pk>/transition/ — change match workflow state."""
    permission_classes = [CanManageAssignments]

    def post(self, request, match_pk):
        from apps.matches.models import Match
        org = get_user_organization(request.user)
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            match = Match.objects.get(pk=match_pk, organization=org)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        target_state = request.data.get("target_state")
        if not target_state:
            return Response({"detail": "target_state is required."}, status=status.HTTP_400_BAD_REQUEST)

        current_state = get_match_workflow(match)

        # Validate transition is allowed
        if not can_transition_workflow(match, target_state):
            return Response(
                {"detail": f"Cannot transition from '{current_state}' to '{target_state}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Role checks per transition
        user = request.user
        role = None
        if not is_system_owner(user):
            from .permission_service import get_role_name
            role = get_role_name(user)

            from .role_constants import (
                WORKFLOW_FINALIZED, WORKFLOW_PUBLISHED, WORKFLOW_REVIEW,
                WORKFLOW_CANCELLED,
                ORG_ADMIN as R_ADMIN, COMPETITION_MANAGER as R_CM,
            )
            # Only org_admin can finalize or publish
            if target_state in (WORKFLOW_FINALIZED, WORKFLOW_PUBLISHED) and role != R_ADMIN:
                return Response(
                    {"detail": "Only Organization Admins can finalize or publish matches."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            # Cancellation: CM (own fixtures) or org_admin
            if target_state == WORKFLOW_CANCELLED:
                if role == R_CM and match.uploaded_by_id != user.id:
                    return Response(
                        {"detail": "You can only cancel fixtures you created."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                if role not in (R_ADMIN, R_CM):
                    return Response(
                        {"detail": "You do not have permission to cancel matches."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
            else:
                # Org admin or competition manager for other transitions
                if role not in (R_ADMIN, R_CM):
                    return Response(
                        {"detail": "You do not have permission to change match workflow."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                # CM can only transition their own fixtures
                if role == R_CM and match.uploaded_by_id != user.id:
                    return Response(
                        {"detail": "You can only manage fixtures you created."},
                        status=status.HTTP_403_FORBIDDEN,
                    )

        old_state = current_state
        match.workflow_state = target_state
        update_fields = ["workflow_state"]
        if target_state == "cancelled":
            from django.utils import timezone as tz
            match.cancelled_at = tz.now()
            update_fields.append("cancelled_at")
        match.save(update_fields=update_fields)

        # Audit
        from .models import AuditLog
        AuditLog.objects.create(
            action=AuditLog.Action.MATCH_WORKFLOW_CHANGE,
            actor=request.user,
            organization=org,
            target_type="Match",
            target_id=match.pk,
            target_label=match.title,
            old_state={"workflow_state": old_state},
            new_state={"workflow_state": target_state},
        )

        return Response({
            "detail": f"Match workflow changed from '{old_state}' to '{target_state}'.",
            "workflow_state": target_state,
        })


class WorkflowStatesView(APIView):
    """GET /api/roles/workflow/states/ — list all workflow states and transitions."""

    def get(self, request):
        return Response({
            "states": [{"value": s[0], "label": s[1]} for s in WORKFLOW_STATES],
            "transitions": WORKFLOW_TRANSITIONS,
        })
