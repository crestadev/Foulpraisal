# core/api/views/live.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from django.utils import timezone

from core.models import Match, LiveSession, LiveEvent, OrganisationMember
from core.api.serializers.live import LiveEventSerializer, CreateLiveEventSerializer


def _can_control_live(role: str) -> bool:
    """Check if role can control live session."""
    return role in ["ORG_ADMIN", "REFEREE"]


class LiveStartView(APIView):
    """Start a live session for a match."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_control_live(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        session, _ = LiveSession.objects.get_or_create(match=match)
        session.is_active = True
        session.started_by = request.user
        session.started_at = session.started_at or timezone.now()
        session.ended_at = None
        session.stream_start_ms = None
        session.time_offset_seconds = 0

        session.save()

        return Response({"detail": "Live started"}, status=status.HTTP_200_OK)


class LiveStopView(APIView):
    """Stop a live session for a match."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_control_live(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        session = get_object_or_404(LiveSession, match=match)
        session.is_active = False
        session.ended_at = timezone.now()
        session.save()

        return Response({"detail": "Live stopped"}, status=status.HTTP_200_OK)


class LiveEventListCreateView(APIView):
    """List and create live events for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)
        session = get_object_or_404(LiveSession, match=match)

        # accept both since_id and since (frontend often uses "since")
        since_id = request.query_params.get("since_id") or request.query_params.get("since")

        qs = session.events.order_by("id")
        if since_id:
            try:
                qs = qs.filter(id__gt=int(since_id))
            except ValueError:
                return Response({"detail": "since_id must be an integer"}, status=status.HTTP_400_BAD_REQUEST)

        ser = LiveEventSerializer(qs, many=True)
        return Response({
            "is_active": session.is_active,
            "stream_start_ms": session.stream_start_ms,
            "time_offset_seconds": session.time_offset_seconds,
            "events": ser.data
        })

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)
        session = get_object_or_404(LiveSession, match=match)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        if not session.is_active:
            return Response({"detail": "Live session not active"}, status=status.HTTP_400_BAD_REQUEST)

        serializer = CreateLiveEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        event_type = data["event_type"]
        payload = data.get("payload", {})

        stream_time_ms = data.get("stream_time_ms", None)

        # Option B: stream timestamp preferred
        if stream_time_ms is not None:
            try:
                stream_ms_val = int(stream_time_ms)
            except (ValueError, TypeError):
                return Response({"detail": "stream_time_ms must be an integer"}, status=status.HTTP_400_BAD_REQUEST)

            # set baseline if missing
            if session.stream_start_ms is None:
                session.stream_start_ms = stream_ms_val
                session.save(update_fields=["stream_start_ms"])

            computed_seconds = (stream_ms_val - session.stream_start_ms) // 1000
            computed_seconds += int(session.time_offset_seconds or 0)
            if computed_seconds < 0:
                computed_seconds = 0

            event = LiveEvent.objects.create(
                session=session,
                created_by=request.user,
                event_type=event_type,
                event_time_seconds=computed_seconds,
                stream_time_ms=stream_ms_val,
                time_source="STREAM",
                payload=payload,
            )
            return Response(LiveEventSerializer(event).data, status=status.HTTP_201_CREATED)

        # Fallback: manual seconds
        event_time_seconds = int(data.get("event_time_seconds", 0) or 0)
        if event_time_seconds < 0:
            event_time_seconds = 0

        event = LiveEvent.objects.create(
            session=session,
            created_by=request.user,
            event_type=event_type,
            event_time_seconds=event_time_seconds,
            stream_time_ms=None,
            time_source="MANUAL",
            payload=payload,
        )
        return Response(LiveEventSerializer(event).data, status=status.HTTP_201_CREATED)
