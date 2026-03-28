from rest_framework.views import APIView
from rest_framework.response import Response
from .models import Role
from .serializers import RoleListSerializer


class AvailableRolesView(APIView):
    """GET /api/roles/ — list assignable (non-system) roles."""

    def get(self, request):
        roles = Role.objects.filter(is_system_role=False)
        return Response(RoleListSerializer(roles, many=True).data)
