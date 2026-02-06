# core/api/views/incidents.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.conf import settings

from core.models import Match, Incident, IncidentVideoRef, MatchMedia, StreamConfig, OrganisationMember
from core.api.serializers.incidents import (
    IncidentSerializer,
    ManualIncidentCreateSerializer,
    IncidentOverrideSerializer,
    IncidentClipUpdateSerializer,
)


class OrgIncidentsView(APIView):
    """
    Org-wide incidents endpoint.
    GET /api/incidents/ - returns all incidents for user's organisation
    Query params: match_id, status, source, incident_type
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            membership = OrganisationMember.objects.get(user=request.user)
        except OrganisationMember.DoesNotExist:
            return Response({"detail": "User not in organisation"}, status=status.HTTP_403_FORBIDDEN)

        org = membership.organisation
        qs = Incident.objects.filter(match__organisation=org).select_related(
            "match", "created_by", "overridden_by"
        ).prefetch_related("video_ref").order_by("-created_at")

        # Optional filters
        match_id = request.query_params.get("match_id")
        if match_id:
            qs = qs.filter(match_id=match_id)

        status_filter = request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter.upper())

        source_filter = request.query_params.get("source")
        if source_filter:
            qs = qs.filter(source=source_filter.upper())

        incident_type = request.query_params.get("incident_type")
        if incident_type:
            qs = qs.filter(incident_type=incident_type.upper())

        return Response(IncidentSerializer(qs, many=True, context={"request": request}).data)


class MatchIncidentsView(APIView):
    """List incidents for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        try:
            membership = OrganisationMember.objects.get(user=request.user)
        except OrganisationMember.DoesNotExist:
            return Response({"detail": "User not in organisation"}, status=status.HTTP_403_FORBIDDEN)

        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        qs = match.incidents.select_related(
            "created_by", "overridden_by"
        ).prefetch_related("video_ref").order_by("-created_at")
        return Response(IncidentSerializer(qs, many=True, context={"request": request}).data)


class ManualIncidentCreateView(APIView):
    """Create a manual incident for a match."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        try:
            membership = OrganisationMember.objects.get(user=request.user)
        except OrganisationMember.DoesNotExist:
            return Response({"detail": "User not in organisation"}, status=status.HTTP_403_FORBIDDEN)

        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = ManualIncidentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        v = ser.validated_data

        # --- compute base event time in ms ---
        if "event_time_ms" in v:
            event_ms = int(v["event_time_ms"])
        elif "event_time_seconds" in v:
            event_ms = int(v["event_time_seconds"]) * 1000
        else:
            event_ms = 0

        # --- compute clip window ---
        if "clip_start_ms" in v and "clip_end_ms" in v:
            clip_start_ms = int(v["clip_start_ms"])
            clip_end_ms = int(v["clip_end_ms"])
        else:
            clip_start_ms = max(0, event_ms - 10_000)
            clip_end_ms = event_ms + 2_000

        # keep seconds field for compatibility
        event_sec = max(0, event_ms // 1000)

        inc = Incident.objects.create(
            match=match,
            source="MANUAL",
            status="OPEN",
            incident_type=v["incident_type"],
            event_time_seconds=event_sec,
            event_time_ms=event_ms,
            clip_start_ms=clip_start_ms,
            clip_end_ms=clip_end_ms,
            payload=v.get("payload", {}),
            created_by=request.user,
        )

        # --- attach video ref if media_id provided (UPLOAD mode) ---
        media_id = v.get("media_id")
        if media_id:
            media = get_object_or_404(MatchMedia, id=media_id, match=match)
            IncidentVideoRef.objects.update_or_create(
                incident=inc,
                defaults={
                    "ref_type": "UPLOAD",
                    "media": media,
                    "hls_url": None,
                },
            )

        return Response(IncidentSerializer(inc, context={"request": request}).data, status=status.HTTP_201_CREATED)


class IncidentClipUpdateView(APIView):
    """Update incident clip window."""
    permission_classes = [IsAuthenticated]

    def patch(self, request, incident_id):
        membership = OrganisationMember.objects.get(user=request.user)
        inc = get_object_or_404(
            Incident,
            id=incident_id,
            match__organisation=membership.organisation
        )

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = IncidentClipUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data

        start_ms = int(v["clip_start_ms"])
        end_ms = int(v["clip_end_ms"])
        if end_ms <= start_ms:
            return Response(
                {"detail": "clip_end_ms must be greater than clip_start_ms"},
                status=status.HTTP_400_BAD_REQUEST
            )

        inc.clip_start_ms = max(0, start_ms)
        inc.clip_end_ms = max(0, end_ms)

        if "event_time_ms" in v:
            inc.event_time_ms = max(0, int(v["event_time_ms"]))
            inc.event_time_seconds = inc.event_time_ms // 1000

        inc.save(update_fields=["clip_start_ms", "clip_end_ms", "event_time_ms", "event_time_seconds"])
        return Response(IncidentSerializer(inc, context={"request": request}).data)


class IncidentOverrideView(APIView):
    """
    Override incident status (decision).
    PATCH /api/incidents/<incident_id>/override/
    Body: { "status": "CONFIRMED"|"OVERTURNED"|"DISMISSED", "override_reason": "..." }
    Only ORG_ADMIN and REFEREE can override.
    """
    permission_classes = [IsAuthenticated]

    def patch(self, request, incident_id):
        try:
            membership = OrganisationMember.objects.get(user=request.user)
        except OrganisationMember.DoesNotExist:
            return Response({"detail": "User not in organisation"}, status=status.HTTP_403_FORBIDDEN)

        # Verify incident belongs to user's organisation
        inc = get_object_or_404(Incident, id=incident_id, match__organisation=membership.organisation)

        # Role check
        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response(
                {"detail": "Only ORG_ADMIN and REFEREE can override decisions"},
                status=status.HTTP_403_FORBIDDEN
            )

        ser = IncidentOverrideSerializer(data=request.data)
        if not ser.is_valid():
            return Response(ser.errors, status=status.HTTP_400_BAD_REQUEST)

        # Update incident fields
        inc.status = ser.validated_data["status"]
        inc.override_reason = ser.validated_data.get("override_reason", "")
        inc.overridden_by = request.user
        inc.overridden_at = timezone.now()
        inc.save(update_fields=["status", "override_reason", "overridden_by", "overridden_at"])

        return Response(IncidentSerializer(inc, context={"request": request}).data)


class SimulateAutoTriggerView(APIView):
    """Simulate an auto trigger (AI trigger demo)."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        # Only ORG_ADMIN or REFEREE can create auto triggers (demo control)
        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        # Create an OPEN incident, source AI (auto trigger)
        stream_time_ms = request.data.get("stream_time_ms", None)
        if stream_time_ms is not None:
            try:
                stream_time_ms = int(stream_time_ms)
            except (ValueError, TypeError):
                return Response({"detail": "stream_time_ms must be integer"}, status=status.HTTP_400_BAD_REQUEST)
            t_sec = max(0, stream_time_ms // 1000)
        else:
            t_sec = 0

        inc = Incident.objects.create(
            match=match,
            source="AI",
            status="OPEN",
            incident_type=request.data.get("incident_type", "FOUL_SUSPECT"),
            event_time_seconds=t_sec,
            event_time_ms=stream_time_ms or 0,
            clip_start_ms=max(0, (stream_time_ms or 0) - 10_000),
            clip_end_ms=(stream_time_ms or 0) + 2_000,
            payload={
                "auto_trigger": True,
                "stream_time_ms": stream_time_ms,
                "reason": request.data.get("reason", "Movement-based trigger"),
                "confidence": request.data.get("confidence", 0.72),
            },
            created_by=request.user,
        )

        # Attach HLS DVR reference if available
        cfg = StreamConfig.objects.filter(match=match).first()
        hls_url = getattr(cfg, "hls_url", None) or getattr(cfg, "hls_dvr_url", None) or None

        if hls_url:
            IncidentVideoRef.objects.update_or_create(
                incident=inc,
                defaults={
                    "ref_type": "HLS_DVR",
                    "hls_url": hls_url,
                    "dvr_window_sec": getattr(cfg, "dvr_window_sec", 60),
                    "media": None,
                },
            )

        return Response(IncidentSerializer(inc, context={"request": request}).data, status=status.HTTP_201_CREATED)
