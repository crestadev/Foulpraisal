"""
Session lifecycle service — supports multi-source types.
"""
import logging
from django.utils import timezone
from ..models import LiveSession
from .source_service import validate_source_config, is_server_source, update_source_status

logger = logging.getLogger(__name__)


def create_session(organization, user, source_type="screen", source_label="",
                   name="", source_config=None, visibility="private"):
    """Create a new live session in CREATED state."""
    # Validate and normalize source config
    config = source_config or {}
    normalized_config, config_err = validate_source_config(source_type, config)
    if config_err:
        return None, config_err

    session = LiveSession.objects.create(
        organization=organization,
        created_by=user,
        name=name,
        source_type=source_type,
        source_label=source_label,
        source_config=normalized_config,
        status=LiveSession.Status.CREATED,
        source_status=LiveSession.SourceStatus.INACTIVE,
        visibility=visibility,
    )
    logger.info("Created LiveSession %s (type=%s) for org %s", session.pk, source_type, organization.pk)
    return session, None


def start_session(session):
    """Transition session to RUNNING. Returns (session, error_msg)."""
    if session.status != LiveSession.Status.CREATED:
        return session, f"Cannot start session in '{session.status}' state."

    # For server-side sources (RTSP), start ingestion
    if is_server_source(session.source_type):
        from .rtsp_service import start_rtsp_ingestion
        update_source_status(session, LiveSession.SourceStatus.CONNECTING, "Connecting to stream...")
        ok, err = start_rtsp_ingestion(session)
        if not ok:
            update_source_status(session, LiveSession.SourceStatus.FAILED, err or "Connection failed.")
            return session, err
    else:
        # Browser-side sources — mark active (browser handles capture)
        update_source_status(session, LiveSession.SourceStatus.ACTIVE, "Capturing.")

    session.status = LiveSession.Status.RUNNING
    session.started_at = timezone.now()
    session.save(update_fields=["status", "started_at", "updated_at"])
    logger.info("Started LiveSession %s", session.pk)
    return session, None


def stop_session(session):
    """Transition session to STOPPED. Returns (session, error_msg)."""
    if session.status not in (LiveSession.Status.RUNNING, LiveSession.Status.STREAM_READY, LiveSession.Status.STOPPING):
        return session, f"Cannot stop session in '{session.status}' state."

    # For server-side sources, stop ingestion and get recording
    if is_server_source(session.source_type):
        from .rtsp_service import stop_rtsp_ingestion
        from ..utils.ffmpeg_utils import probe_duration
        recording_path = stop_rtsp_ingestion(session)
        if recording_path:
            # Set the recording file on the session
            from pathlib import Path
            from django.conf import settings
            rel_path = str(Path(recording_path).relative_to(settings.MEDIA_ROOT)).replace("\\", "/")
            session.full_recording_file.name = rel_path
            duration = probe_duration(recording_path)
            if duration:
                session.full_recording_duration_seconds = duration
            session.save(update_fields=[
                "full_recording_file", "full_recording_duration_seconds", "updated_at",
            ])
    else:
        update_source_status(session, LiveSession.SourceStatus.INACTIVE, "Session stopped.")

    session.status = LiveSession.Status.STOPPED
    session.ended_at = timezone.now()
    session.save(update_fields=["status", "ended_at", "updated_at"])

    # Track whether the live session was public on the linked match
    # Revert match to org_only on stop — user must explicitly confirm publication
    if session.match and session.visibility == LiveSession.Visibility.PUBLIC:
        session.match.was_live_public = True
        if not session.match.publish_after_live_prompt_shown:
            session.match.visibility = "org_only"
        session.match.save(update_fields=["was_live_public", "visibility"])

    logger.info("Stopped LiveSession %s", session.pk)
    return session, None
