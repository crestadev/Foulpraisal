"""
Live Mode API views.
"""
import logging

from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import LiveSession, LiveIncident
from .permissions import CanAccessLiveMode
from .serializers import (
    LiveSessionSerializer,
    LiveSessionCreateSerializer,
    LiveIncidentSerializer,
    ManualTriggerSerializer,
    IncidentReviewSerializer,
)
from .services.session_service import create_session, start_session, stop_session
from .services.incident_service import create_incident, start_incident_processing, process_session_incidents
from .services.review_service import review_incident
from .services.storage_service import (
    delete_incident as svc_delete_incident,
    delete_session as svc_delete_session,
)
from .utils.constants import PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS, MIN_BUFFER_SECONDS

logger = logging.getLogger(__name__)


def _get_session_for_user(user, session_id):
    """Return a session scoped to the user's org, or None."""
    org = getattr(user, "organization", None)
    if not org:
        return None
    return LiveSession.objects.filter(pk=session_id, organization=org).first()


class LiveConfigView(APIView):
    """Return live mode client config (trigger window, etc.)."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request):
        return Response({
            "pre_trigger_seconds": PRE_TRIGGER_SECONDS,
            "post_trigger_seconds": POST_TRIGGER_SECONDS,
            "min_buffer_seconds": MIN_BUFFER_SECONDS,
        })


class SessionListCreateView(APIView):
    """
    GET  /api/live/sessions/        — list sessions for the user's org.
    POST /api/live/sessions/        — create a new live session.
    """
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request):
        org = getattr(request.user, "organization", None)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        sessions = LiveSession.objects.filter(organization=org)
        return Response(
            LiveSessionSerializer(sessions, many=True, context={"request": request}).data
        )

    def post(self, request):
        ser = LiveSessionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        session = create_session(
            organization=request.user.organization,
            user=request.user,
            source_type=ser.validated_data["source_type"],
            source_label=ser.validated_data.get("source_label", ""),
            name=ser.validated_data.get("name", ""),
        )
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class SessionDetailView(APIView):
    """GET /api/live/sessions/{id}/ — session detail."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class SessionStartView(APIView):
    """POST /api/live/sessions/{id}/start/ — start a session."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        session, err = start_session(session)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class SessionStopView(APIView):
    """POST /api/live/sessions/{id}/stop/ — stop a session."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        # Accept the full recording upload
        full_recording = request.FILES.get("full_recording")
        if full_recording:
            from .utils.media_paths import full_recording_upload_path
            from .utils.ffmpeg_utils import probe_duration
            from pathlib import Path
            from django.conf import settings

            rel_path = full_recording_upload_path(session.pk)
            abs_path = Path(settings.MEDIA_ROOT) / rel_path
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            with open(abs_path, "wb") as f:
                for chunk in full_recording.chunks():
                    f.write(chunk)
            session.full_recording_file.name = rel_path
            duration = probe_duration(str(abs_path))
            if duration:
                session.full_recording_duration_seconds = duration
            session.save(update_fields=[
                "full_recording_file", "full_recording_duration_seconds", "updated_at",
            ])

        session, err = stop_session(session)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        # Process all pending incidents from full recording
        if session.full_recording_file:
            process_session_incidents(session)

        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class SessionDeleteView(APIView):
    """DELETE /api/live/sessions/{id}/ — permanently delete session and all media."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def delete(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        svc_delete_session(session)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SessionIncidentsView(APIView):
    """GET /api/live/sessions/{id}/incidents/ — list incidents."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        incidents = session.incidents.all()
        return Response(
            LiveIncidentSerializer(incidents, many=True, context={"request": request}).data
        )


class ManualTriggerView(APIView):
    """POST /api/live/sessions/{id}/manual-trigger/ — flag an incident."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def post(self, request, session_id):
        logger.info(
            "ManualTrigger: user=%s org=%s session_id=%s payload=%s",
            request.user.pk, getattr(request.user.organization, "pk", None),
            session_id, request.data,
        )
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        logger.info("ManualTrigger: session %s status=%s", session_id, session.status)

        ser = ManualTriggerSerializer(data=request.data)
        if not ser.is_valid():
            logger.warning("ManualTrigger: validation errors=%s", ser.errors)
            return Response(ser.errors, status=status.HTTP_400_BAD_REQUEST)

        incident, err = create_incident(
            session,
            offset_seconds=ser.validated_data.get("offset_seconds"),
            trigger_reason=ser.validated_data.get("trigger_reason", ""),
        )
        if err:
            logger.warning("ManualTrigger: create_incident error=%s", err)
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        logger.info("ManualTrigger: created incident %s", incident.pk)
        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class IncidentDetailView(APIView):
    """GET /api/live/incidents/{id}/ — incident detail with progress."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data
        )


class IncidentUploadSnapshotView(APIView):
    """POST /api/live/incidents/{id}/upload-snapshot/ — upload recording snapshot for clip extraction."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

        snapshot_file = request.FILES.get("recording_snapshot")
        if not snapshot_file:
            return Response(
                {"detail": "No recording_snapshot file provided."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate the upload
        from .utils.validators import validate_webm_upload
        try:
            validate_webm_upload(snapshot_file)
        except Exception as e:
            return Response(
                {"detail": str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Save snapshot to disk
        from .utils.media_paths import incident_media_dir
        media_dir = incident_media_dir(incident.live_session_id, incident.pk)
        media_dir.mkdir(parents=True, exist_ok=True)
        snapshot_path = media_dir / "recording_snapshot.webm"
        with open(snapshot_path, "wb") as f:
            for chunk in snapshot_file.chunks():
                f.write(chunk)

        # Launch clip extraction from the snapshot
        start_incident_processing(incident, str(snapshot_path))

        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data,
            status=status.HTTP_202_ACCEPTED,
        )


class IncidentReviewView(APIView):
    """POST /api/live/incidents/{id}/review/ — submit review decision."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def post(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = IncidentReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        incident, err = review_incident(
            incident,
            decision=ser.validated_data["decision"],
            review_note=ser.validated_data.get("review_note", ""),
        )
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data
        )


class IncidentDeleteView(APIView):
    """DELETE /api/live/incidents/{id}/ — permanently delete incident."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def delete(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)
        svc_delete_incident(incident)
        return Response(status=status.HTTP_204_NO_CONTENT)
