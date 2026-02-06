# core/api/views/auth.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.permissions import IsAuthenticated

from core.models import OrganisationMember
from core.api.serializers.auth import RegisterOrganisationSerializer


class RegisterOrganisationView(APIView):
    """Register a new organisation with initial admin user."""
    permission_classes = []

    def post(self, request):
        serializer = RegisterOrganisationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user, organisation = serializer.save()

        refresh = RefreshToken.for_user(user)

        return Response(
            {
                "refresh": str(refresh),
                "access": str(refresh.access_token),
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                },
                "organisation": {
                    "id": organisation.id,
                    "name": organisation.name,
                    "subscription_plan": organisation.subscription_plan,
                },
            },
            status=status.HTTP_201_CREATED,
        )


class CurrentUserView(APIView):
    """Get current authenticated user details."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        membership = OrganisationMember.objects.filter(user=user).first()
        if not membership:
            return Response(
                {"detail": "User has no organisation"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "role": membership.role,
                "organisation": {
                    "id": membership.organisation.id,
                    "name": membership.organisation.name,
                    "subscription_plan": membership.organisation.subscription_plan,
                },
            }
        )
