"""
Session service — create, start, stop, delete live sessions.
Supports all source types (screen, camera, virtual_camera, file_live, rtsp).
"""
import logging
import os
import shutil

from django.conf import settings
from django.utils import timezone

from apps.live_mode.models import LiveSession
from apps.live_mode.utils.constants import (
    SESSION_STATUS_CREATED, SESSION_STATUS_CONNECTING,
    SESSION_STATUS_RUNNING, SESSION_STATUS_STOPPING,
    SESSION_STATUS_STOPPED, SESSION_STATUS_DEGRADED,
    SESSION_STATUS_FAILED,
    SOURCE_RTSP, BROWSER_SOURCES, SERVER_SOURCES,
    SOURCE_STATUS_IDLE, SOURCE_STATUS_DISCONNECTED,
    PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS,
    MIN_BUFFER_REQUIRED_SECONDS,
)
from apps.live_mode.utils.media_paths import live_session_dir
from apps.live_mode.utils.source_normalizers import (
    normalize_source_config, get_preview_mode,
)

logger = logging.getLogger(__name__)


def create_session(user, source_type="screen", source_name="",
                   source_config=None, source_label=""):
    """Create a new live session for the user's organization."""
    config = normalize_source_config(source_type, source_config)
    preview = get_preview_mode(source_type)

    session = LiveSession.objects.create(
        organization=user.organization,
        created_by=user,
        source_type=source_type,
        source_name=source_name,
        source_label=source_label or source_name or "",
        source_config=config,
        source_status=SOURCE_STATUS_IDLE,
        preview_mode=preview,
        status=SESSION_STATUS_CREATED,
        config={
            "pre_trigger_seconds": PRE_TRIGGER_SECONDS,
            "post_trigger_seconds": POST_TRIGGER_SECONDS,
            "min_buffer_required_seconds": MIN_BUFFER_REQUIRED_SECONDS,
        },
    )
    logger.info("[LiveSession] Created session #%d type=%s for org=%d user=%s",
                session.pk, source_type, user.organization_id, user.username)
    return session


def start_session(session):
    """
    Mark session as running.
    For RTSP, also starts the server-side ingest worker.
    """
    if session.status != SESSION_STATUS_CREATED:
        raise ValueError(f"Cannot start session in '{session.status}' state.")

    # For RTSP sources, start the ingest worker
    if session.source_type == SOURCE_RTSP:
        session.status = SESSION_STATUS_CONNECTING
        session.started_at = timezone.now()
        session.save(update_fields=["status", "started_at", "updated_at"])

        try:
            from apps.live_mode.services.rtsp_service import start_rtsp_ingest
            start_rtsp_ingest(session)
            session.status = SESSION_STATUS_RUNNING
            session.save(update_fields=["status", "updated_at"])
        except Exception as e:
            logger.error("[LiveSession] RTSP ingest failed for session #%d: %s",
                         session.pk, e)
            session.status = SESSION_STATUS_FAILED
            session.save(update_fields=["status", "updated_at"])
            raise ValueError(f"Failed to start RTSP stream: {e}")
    else:
        session.status = SESSION_STATUS_RUNNING
        session.started_at = timezone.now()
        session.save(update_fields=["status", "started_at", "updated_at"])

    logger.info("[LiveSession] Started session #%d (type=%s)", session.pk, session.source_type)
    return session


def stop_session(session, full_recording_path="", duration_seconds=None, metadata=None):
    """
    Mark session as stopped and store full recording info.
    For RTSP, also stops the ingest worker and assembles the full recording.
    """
    if session.status not in (SESSION_STATUS_RUNNING, SESSION_STATUS_STOPPING,
                               SESSION_STATUS_CONNECTING, SESSION_STATUS_DEGRADED):
        raise ValueError(f"Cannot stop session in '{session.status}' state.")

    # For RTSP, stop the ingest worker and assemble recording
    if session.source_type == SOURCE_RTSP:
        try:
            from apps.live_mode.services.rtsp_service import (
                stop_rtsp_ingest, assemble_rtsp_full_recording,
            )
            stop_rtsp_ingest(session)
            if not full_recording_path:
                full_recording_path = assemble_rtsp_full_recording(session)
        except Exception as e:
            logger.warning("[LiveSession] RTSP cleanup error for session #%d: %s",
                           session.pk, e)

    session.status = SESSION_STATUS_STOPPED
    session.ended_at = timezone.now()
    session.source_status = SOURCE_STATUS_DISCONNECTED
    if full_recording_path:
        session.full_match_file = full_recording_path
    if duration_seconds is not None:
        session.full_match_duration_seconds = duration_seconds
    if metadata:
        session.recording_metadata = metadata
    session.save(update_fields=[
        "status", "ended_at", "source_status", "full_match_file",
        "full_match_duration_seconds", "recording_metadata", "updated_at",
    ])
    logger.info("[LiveSession] Stopped session #%d", session.pk)
    return session


def delete_session(session):
    """
    Permanently delete a session, all its incidents, and all media files.
    """
    session_id = session.pk
    org_id = session.organization_id

    # Stop RTSP if still running
    if session.source_type == SOURCE_RTSP and session.status in (
        SESSION_STATUS_RUNNING, SESSION_STATUS_CONNECTING
    ):
        try:
            from apps.live_mode.services.rtsp_service import stop_rtsp_ingest
            stop_rtsp_ingest(session)
        except Exception:
            pass

    # Delete all incident media first
    for incident in session.incidents.all():
        from apps.live_mode.services.incident_service import delete_incident_media
        delete_incident_media(incident)

    # Delete full session directory (recording + incident dirs)
    session_dir = live_session_dir(session_id)
    if os.path.isdir(session_dir):
        shutil.rmtree(session_dir, ignore_errors=True)
        logger.info("[LiveSession] Deleted media dir: %s", session_dir)

    # Delete DB records (cascades to incidents and trigger logs)
    session.delete()
    logger.info("[LiveSession] Permanently deleted session #%d (org=%s)", session_id, org_id)
