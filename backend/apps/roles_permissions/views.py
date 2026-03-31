from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from django.shortcuts import get_object_or_404
from .models import Role, TeamManagerAssignment
from .serializers import RoleListSerializer, TeamManagerAssignmentSerializer
from .permissions import CanManageMembers
from .permission_service import is_system_owner, is_org_admin, is_team_manager
from .utils import get_user_organization


class AvailableRolesView(APIView):
    """GET /api/roles/ — list assignable (non-system) roles."""

    def get(self, request):
        roles = Role.objects.filter(is_system_role=False)
        return Response(RoleListSerializer(roles, many=True).data)


class TeamManagerAssignmentListCreateView(APIView):
    """
    GET  /api/roles/team-assignments/             — list all team manager assignments in org
    POST /api/roles/team-assignments/             — assign a team to a team manager
    """
    permission_classes = [CanManageMembers]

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

        # Validate user is a team_manager in this org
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
        if role_name != "team_manager":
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
    permission_classes = [CanManageMembers]

    def delete(self, request, pk):
        org = get_user_organization(request.user)
        assignment = get_object_or_404(TeamManagerAssignment, pk=pk, organization=org)
        assignment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeamManagersByTeamView(APIView):
    """GET /api/roles/team-assignments/by-team/<team_pk>/ — list managers for a specific team."""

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
        if is_system_owner(user) or is_org_admin(user):
            return Response({"managed_team_ids": None})  # unrestricted
        if is_team_manager(user):
            ids = list(
                TeamManagerAssignment.objects.filter(user=user)
                .values_list("team_id", flat=True)
            )
            return Response({"managed_team_ids": ids})
        return Response({"managed_team_ids": []})
