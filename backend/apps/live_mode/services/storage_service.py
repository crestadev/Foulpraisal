"""
Storage service — permanent delete for incidents and sessions.
"""
import logging
import shutil
from pathlib import Path

from django.conf import settings
from ..models import LiveSession, LiveIncident
from ..utils.media_paths import session_media_dir, incident_media_dir

logger = logging.getLogger(__name__)


def delete_incident(incident):
    """
    Hard-delete an incident: remove media files, then DB record.
    """
    session = incident.live_session
    media_dir = incident_media_dir(session.pk, incident.pk)

    # Delete clip file
    if incident.clip_file:
        clip_path = Path(settings.MEDIA_ROOT) / str(incident.clip_file)
        if clip_path.is_file():
            clip_path.unlink()
            logger.info("Deleted clip file: %s", clip_path)

    # Delete temp segment directory
    if media_dir.is_dir():
        shutil.rmtree(str(media_dir), ignore_errors=True)
        logger.info("Deleted incident media dir: %s", media_dir)

    incident_id = incident.pk
    incident.delete()
    logger.info("Hard-deleted incident %s from DB.", incident_id)


def delete_session(session):
    """
    Hard-delete an entire session: all incidents, media, and DB records.
    """
    session_id = session.pk

    # Delete all incidents first (triggers per-incident cleanup)
    for incident in session.incidents.all():
        delete_incident(incident)

    # Delete full recording file
    if session.full_recording_file:
        rec_path = Path(settings.MEDIA_ROOT) / str(session.full_recording_file)
        if rec_path.is_file():
            rec_path.unlink()
            logger.info("Deleted full recording: %s", rec_path)

    # Delete entire session media directory
    media_dir = session_media_dir(session_id)
    if media_dir.is_dir():
        shutil.rmtree(str(media_dir), ignore_errors=True)
        logger.info("Deleted session media dir: %s", media_dir)

    session.delete()
    logger.info("Hard-deleted session %s from DB.", session_id)
