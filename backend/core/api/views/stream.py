# core/api/views/stream.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404

from core.models import Match, StreamConfig, OrganisationMember
from core.api.serializers.stream import StreamConfigSerializer, StreamConfigCreateSerializer


def _is_premium(org):
    """Check if organisation has premium subscription."""
    return org.subscription_plan == "PREMIUM"


class StreamConfigView(APIView):
    """Get and update stream configuration for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )
        return Response(StreamConfigSerializer(cfg).data)

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role not in ["ORG_ADMIN", "MANAGER"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = StreamConfigCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )
        cfg.source_type = ser.validated_data["source_type"]
        cfg.stream_url = ser.validated_data.get("stream_url") or None
        cfg.status = "CONFIGURED"
        cfg.last_error = ""
        cfg.save()

        match.analysis_mode = "LIVE"
        match.save(update_fields=["analysis_mode"])

        return Response(StreamConfigSerializer(cfg).data, status=status.HTTP_200_OK)


class StreamConnectView(APIView):
    """Connect to stream (stub for future implementation)."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        # enforce premium on backend
        if not _is_premium(membership.organisation):
            return Response({"detail": "Premium subscription required"}, status=status.HTTP_403_FORBIDDEN)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )

        if cfg.status == "NOT_CONFIGURED":
            return Response({"detail": "Configure stream first"}, status=status.HTTP_400_BAD_REQUEST)

        # STUB: real connection later
        cfg.status = "CONNECTING"
        cfg.last_error = ""
        cfg.save()

        return Response({"detail": "Connecting (stub)", "status": cfg.status})


class StreamStatusView(APIView):
    """Get stream status for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )
        return Response(StreamConfigSerializer(cfg).data)
