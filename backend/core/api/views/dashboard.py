# core/api/views/dashboard.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from core.models import OrganisationMember, Team, Player, Match, Incident


class DashboardView(APIView):
    """Dashboard summary for different roles."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            membership = OrganisationMember.objects.get(user=request.user)
        except OrganisationMember.DoesNotExist:
            return Response({"detail": "User not in organisation"}, status=403)

        org = membership.organisation
        role = membership.role

        # Base data for all roles
        data = {
            "organisation": org.name,
            "subscription_plan": org.subscription_plan,
            "role": role,
        }

        # Open incidents count (useful for multiple roles)
        open_incidents = Incident.objects.filter(
            match__organisation=org,
            status="OPEN"
        ).count()

        if role == "ORG_ADMIN":
            data.update({
                "total_teams": org.teams.count(),
                "total_players": Player.objects.filter(team__organisation=org).count(),
                "total_matches": org.matches.count(),
                "open_incidents": open_incidents,
            })

        elif role == "MANAGER":
            teams = Team.objects.filter(members__user=request.user)
            data.update({
                "my_teams": teams.count(),
                "my_players": Player.objects.filter(team__in=teams).count(),
                "my_matches": Match.objects.filter(organisation=org).count(),
                "open_incidents": open_incidents,
            })

        elif role == "REFEREE":
            data.update({
                "total_matches": org.matches.count(),
                "open_incidents": open_incidents,
            })

        elif role == "ANALYST":
            data.update({
                "total_matches": org.matches.count(),
                "total_players": Player.objects.filter(team__organisation=org).count(),
                "open_incidents": open_incidents,
            })

        elif role == "COACH":
            data.update({
                "total_matches": org.matches.count(),
                "total_players": Player.objects.filter(team__organisation=org).count(),
            })

        return Response(data)
