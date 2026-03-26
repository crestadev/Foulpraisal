"""
Live Mode API views.
"""
import json
import logging
import os

from django.conf import settings
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from .models import LiveSession, LiveIncident
from .permissions import CanAccessLiveMode
from .serializers import (
    LiveSessionCreateSerializer, LiveSessionSerializer,
    LiveIncidentSerializer, ManualTriggerSerializer,
    IncidentReviewSerializer,
    TrimAnalyzeSerializer, TrimSaveSerializer,
)
from .services.session_service import (
    create_session, start_session, stop_session, delete_session,
)
from .services.incident_service import (
    create_manual_trigger, upload_incident_segments,
    review_incident, delete_incident,
)
from .services.trim_review_service import (
    get_trim_context, analyze_trim, save_trim_as_incident,
)
from .services.source_service import get_source_status_detail
from .utils.media_paths import (
    full_recording_path, full_recording_relative, ensure_dir,
)

logger = logging.getLogger(__name__)


def _get_org_session(request, session_id):
    """Fetch a session scoped to the user's organization."""
    try:
        return LiveSession.objects.get(
            pk=session_id,
            organization=request.user.organization,
        )
    except LiveSession.DoesNotExist:
        return None


def _get_org_incident(request, incident_id):
    """Fetch an incident scoped to the user's organization."""
    try:
        return LiveIncident.objects.get(
            pk=incident_id,
            session__organization=request.user.organization,
        )
    except LiveIncident.DoesNotExist:
        return None


# ─── Session Endpoints ──────────────────────────────────────────


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def create_live_session(request):
    """POST /api/live/sessions/ — Create a new live session."""
    serializer = LiveSessionCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    session = create_session(
        user=request.user,
        source_type=serializer.validated_data["source_type"],
        source_name=serializer.validated_data.get("source_name", ""),
        source_config=serializer.validated_data.get("source_config"),
        source_label=serializer.validated_data.get("source_label", ""),
    )
    return Response(
        LiveSessionSerializer(session, context={"request": request}).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def start_live_session(request, session_id):
    """POST /api/live/sessions/{id}/start/ — Start a live session."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    try:
        session = start_session(session)
    except ValueError as e:
        return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(LiveSessionSerializer(session, context={"request": request}).data)


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
@parser_classes([MultiPartParser, FormParser])
def stop_live_session(request, session_id):
    """POST /api/live/sessions/{id}/stop/ — Stop session and upload full recording."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    # Handle full recording upload
    recording_file = request.FILES.get("file")
    recording_rel_path = ""
    duration = None
    metadata = {}

    if recording_file:
        ext = os.path.splitext(recording_file.name)[1] or ".webm"
        # Sanitize extension
        ext = ext.lower()
        if ext not in (".webm", ".mp4", ".mkv"):
            ext = ".webm"
        dest = full_recording_path(session.pk, ext=ext.lstrip("."))
        ensure_dir(os.path.dirname(dest))
        with open(dest, "wb") as f:
            for chunk in recording_file.chunks():
                f.write(chunk)
        recording_rel_path = full_recording_relative(session.pk, ext=ext.lstrip("."))
        logger.info("[LiveSession] Saved full recording for session #%d: %s", session.pk, dest)

    if request.data.get("duration_seconds"):
        try:
            duration = float(request.data["duration_seconds"])
        except (ValueError, TypeError):
            pass

    if request.data.get("metadata"):
        try:
            metadata = json.loads(request.data["metadata"]) if isinstance(request.data["metadata"], str) else request.data["metadata"]
        except (json.JSONDecodeError, TypeError):
            pass

    try:
        session = stop_session(session, recording_rel_path, duration, metadata)
    except ValueError as e:
        return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(LiveSessionSerializer(session, context={"request": request}).data)


@api_view(["GET"])
@permission_classes([CanAccessLiveMode])
def get_live_session(request, session_id):
    """GET /api/live/sessions/{id}/ — Get session detail."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(LiveSessionSerializer(session, context={"request": request}).data)


@api_view(["GET"])
@permission_classes([CanAccessLiveMode])
def list_live_sessions(request):
    """GET /api/live/sessions/ — List sessions for the user's org."""
    sessions = LiveSession.objects.filter(
        organization=request.user.organization
    ).order_by("-created_at")[:50]
    return Response(
        LiveSessionSerializer(sessions, many=True, context={"request": request}).data
    )


@api_view(["DELETE"])
@permission_classes([CanAccessLiveMode])
def delete_live_session(request, session_id):
    """DELETE /api/live/sessions/{id}/ — Permanently delete session and all media."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    delete_session(session)
    return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Incident Endpoints ─────────────────────────────────────────


@api_view(["GET"])
@permission_classes([CanAccessLiveMode])
def list_session_incidents(request, session_id):
    """GET /api/live/sessions/{id}/incidents/ — List incidents for a session."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    incidents = session.incidents.all()
    return Response(
        LiveIncidentSerializer(incidents, many=True, context={"request": request}).data
    )


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def manual_trigger(request, session_id):
    """POST /api/live/sessions/{id}/manual-trigger/ — Create manual trigger incident."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    logger.info(
        "[ManualTrigger] session=#%s status=%s payload=%r",
        session_id, session.status, request.data,
    )

    serializer = ManualTriggerSerializer(data=request.data)
    if not serializer.is_valid():
        logger.warning(
            "[ManualTrigger] Validation failed for session #%s: %s",
            session_id, serializer.errors,
        )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    try:
        incident = create_manual_trigger(
            session=session,
            offset_seconds=serializer.validated_data["offset_seconds"],
            trigger_reason=serializer.validated_data.get("trigger_reason", ""),
            pre_trigger_seconds=serializer.validated_data.get("pre_trigger_seconds"),
            post_trigger_seconds=serializer.validated_data.get("post_trigger_seconds"),
        )
    except ValueError as e:
        logger.warning(
            "[ManualTrigger] Service rejected trigger for session #%s: %s",
            session_id, e,
        )
        return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(
        LiveIncidentSerializer(incident, context={"request": request}).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
@parser_classes([MultiPartParser, FormParser])
def upload_segments(request, incident_id):
    """POST /api/live/incidents/{id}/upload-segments/ — Upload buffered incident media."""
    incident = _get_org_incident(request, incident_id)
    if not incident:
        return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

    segment_files = request.FILES.getlist("segments")
    if not segment_files:
        return Response(
            {"detail": "No segment files provided."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    upload_incident_segments(incident, segment_files)
    return Response(
        LiveIncidentSerializer(incident, context={"request": request}).data
    )


@api_view(["GET"])
@permission_classes([CanAccessLiveMode])
def get_incident(request, incident_id):
    """GET /api/live/incidents/{id}/ — Get incident detail with progress."""
    incident = _get_org_incident(request, incident_id)
    if not incident:
        return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(
        LiveIncidentSerializer(incident, context={"request": request}).data
    )


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def review_incident_view(request, incident_id):
    """POST /api/live/incidents/{id}/review/ — Submit foul/no_foul/dismiss + note."""
    incident = _get_org_incident(request, incident_id)
    if not incident:
        return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

    serializer = IncidentReviewSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    try:
        incident = review_incident(
            incident=incident,
            decision=serializer.validated_data["decision"],
            review_note=serializer.validated_data.get("review_note", ""),
            user=request.user,
            review_context=serializer.validated_data.get("review_context", ""),
        )
    except ValueError as e:
        return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(
        LiveIncidentSerializer(incident, context={"request": request}).data
    )


@api_view(["DELETE"])
@permission_classes([CanAccessLiveMode])
def delete_incident_view(request, incident_id):
    """DELETE /api/live/incidents/{id}/ — Permanently delete incident and media."""
    incident = _get_org_incident(request, incident_id)
    if not incident:
        return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

    delete_incident(incident)
    return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Source Status & RTSP Endpoints ────────────────────────────────


@api_view(["GET"])
@permission_classes([CanAccessLiveMode])
def source_status_view(request, session_id):
    """GET /api/live/sessions/{id}/source-status/ — Get source health/preview info."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(get_source_status_detail(session))


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def validate_rtsp_view(request):
    """POST /api/live/rtsp/validate/ — Test RTSP connection before session creation."""
    rtsp_url = request.data.get("rtsp_url", "").strip()
    transport = request.data.get("transport", "tcp")

    if not rtsp_url:
        return Response(
            {"detail": "rtsp_url is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not rtsp_url.startswith("rtsp://"):
        return Response(
            {"detail": "rtsp_url must begin with rtsp://"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    from .services.rtsp_service import validate_rtsp_connection
    success, error_msg = validate_rtsp_connection(rtsp_url, transport)
    return Response({
        "valid": success,
        "error": error_msg,
    })


# ─── Trim Review Endpoints ────────────────────────────────────────


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def trim_review_context(request, session_id):
    """POST /api/live/sessions/{id}/trim-review/context/ — Get trim context metadata."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    if session.status not in ("running", "stopped"):
        return Response(
            {"detail": "Trim Review requires a running or stopped session."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    ctx = get_trim_context(session)
    return Response(ctx)


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def trim_review_analyze(request, session_id):
    """POST /api/live/sessions/{id}/trim-review/analyze/ — Extract + analyze trim clip."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    if session.status not in ("running", "stopped"):
        return Response(
            {"detail": "Trim Review requires a running or stopped session."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    serializer = TrimAnalyzeSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    try:
        result = analyze_trim(
            session,
            start_offset=serializer.validated_data["start_offset_seconds"],
            end_offset=serializer.validated_data["end_offset_seconds"],
            uploaded_source=request.FILES.get("source_file"),
        )
    except ValueError as e:
        return Response({"detail": str(e)}, status=status.HTTP_400_BAD_REQUEST)
    except RuntimeError as e:
        logger.exception("[TrimReview] Analysis failed for session #%d", session_id)
        return Response(
            {"detail": f"Analysis failed: {e}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response(result)


@api_view(["POST"])
@permission_classes([CanAccessLiveMode])
def trim_review_save(request, session_id):
    """POST /api/live/sessions/{id}/trim-review/save/ — Save analyzed trim as incident."""
    session = _get_org_session(request, session_id)
    if not session:
        return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

    serializer = TrimSaveSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    analysis_result = {
        "start_offset_seconds": serializer.validated_data["start_offset_seconds"],
        "end_offset_seconds": serializer.validated_data["end_offset_seconds"],
        "duration_seconds": (
            serializer.validated_data["end_offset_seconds"]
            - serializer.validated_data["start_offset_seconds"]
        ),
        "clip_name": serializer.validated_data["clip_name"],
        "ai_score": serializer.validated_data.get("ai_score"),
        "ai_label": serializer.validated_data.get("ai_label", ""),
        "ai_metadata": serializer.validated_data.get("ai_metadata", {}),
    }

    try:
        incident = save_trim_as_incident(session, analysis_result, user=request.user)
    except Exception as e:
        logger.exception("[TrimReview] Save failed for session #%d", session_id)
        return Response(
            {"detail": f"Failed to save incident: {e}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response(
        LiveIncidentSerializer(incident, context={"request": request}).data,
        status=status.HTTP_201_CREATED,
    )
