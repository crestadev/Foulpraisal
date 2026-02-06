# core/api/views/invites.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from django.core.mail import send_mail
from django.contrib.auth import get_user_model

from core.models import OrganisationMember, OrganisationInvite
from core.permissions import IsOrgAdmin
from core.api.serializers.invites import InviteUserSerializer, AcceptInviteSerializer

User = get_user_model()


class InviteUserView(APIView):
    """Invite a user to the organisation."""
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def post(self, request):
        membership = OrganisationMember.objects.get(user=request.user)

        serializer = InviteUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        invite = OrganisationInvite.objects.create(
            organisation=membership.organisation,
            email=serializer.validated_data["email"],
            role=serializer.validated_data["role"],
        )

        # Send invite email
        send_mail(
            subject="You are invited to join an organisation",
            message=f"Use this token to accept invite: {invite.token}",
            from_email=None,
            recipient_list=[invite.email],
        )

        return Response({"detail": "Invite sent"}, status=status.HTTP_201_CREATED)


class AcceptInviteView(APIView):
    """Accept an organisation invite."""
    permission_classes = []

    def post(self, request):
        serializer = AcceptInviteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        invite = get_object_or_404(
            OrganisationInvite,
            token=serializer.validated_data["token"],
            is_used=False,
        )

        user = User.objects.create_user(
            username=serializer.validated_data["username"],
            password=serializer.validated_data["password"],
            email=invite.email,
        )

        OrganisationMember.objects.create(
            user=user,
            organisation=invite.organisation,
            role=invite.role,
        )

        invite.is_used = True
        invite.save()

        return Response({"detail": "Invite accepted"}, status=status.HTTP_201_CREATED)
