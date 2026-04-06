"""
Storage service — permanent delete for incidents and sessions.

Uses the collect-then-delete pattern:
  1. Collect owned file paths while DB rows still exist.
  2. Delete DB records inside an atomic transaction.
  3. Remove files from disk after successful commit.
"""
import logging
import os
import shutil
from pathlib import Path

from django.conf import settings
from django.db import transaction

from ..utils.media_paths import session_media_dir, incident_media_dir

logger = logging.getLogger(__name__)


def _collect_incident_media(incident):
    """Collect file paths owned by a single incident."""
    files = []
    dirs = []
    media_root = str(settings.MEDIA_ROOT)
    session = incident.live_session

    if incident.clip_file and incident.clip_file.name:
        clip_path = os.path.join(media_root, str(incident.clip_file))
        if os.path.isfile(clip_path):
            files.append(clip_path)

    media_dir = incident_media_dir(session.pk, incident.pk)
    if media_dir.is_dir():
        dirs.append(str(media_dir))

    return files, dirs


def delete_incident(incident):
    """
    Hard-delete an incident: remove DB record, then media files.
    """
    incident_id = incident.pk

    # Collect paths before deletion
    files, dirs = _collect_incident_media(incident)

    # DB delete
    with transaction.atomic():
        incident.delete()
    logger.info("Hard-deleted incident %s from DB.", incident_id)

    # Filesystem cleanup
    for fpath in files:
        try:
            if os.path.isfile(fpath):
                os.remove(fpath)
                logger.info("Deleted clip file: %s", fpath)
        except Exception as exc:
            logger.warning("Failed to remove file %s: %s", fpath, exc)

    for dpath in dirs:
        try:
            if os.path.isdir(dpath):
                shutil.rmtree(dpath, ignore_errors=True)
                logger.info("Deleted incident media dir: %s", dpath)
        except Exception as exc:
            logger.warning("Failed to remove dir %s: %s", dpath, exc)


def delete_session(session):
    """
    Hard-delete an entire session: collect all media paths, delete DB
    records atomically, then remove files from disk.
    """
    session_id = session.pk
    media_root = str(settings.MEDIA_ROOT)

    # ── Collect ALL media paths (session + all incidents) ──
    all_files = []
    all_dirs = []

    # Incident media
    for incident in session.incidents.all():
        files, dirs = _collect_incident_media(incident)
        all_files.extend(files)
        all_dirs.extend(dirs)

    # Full recording file
    if session.full_recording_file and session.full_recording_file.name:
        rec_path = os.path.join(media_root, str(session.full_recording_file))
        if os.path.isfile(rec_path):
            all_files.append(rec_path)

    # Entire session media directory (catches any files the above missed)
    sess_dir = session_media_dir(session_id)
    if sess_dir.is_dir():
        all_dirs.append(str(sess_dir))

    logger.info(
        "Session #%s media inventory: %d files, %d directories",
        session_id, len(all_files), len(all_dirs),
    )

    # ── DB delete (atomic) ──
    with transaction.atomic():
        session.delete()
    logger.info("Hard-deleted session %s from DB.", session_id)

    # ── Filesystem cleanup (post-commit) ──
    removed_files = 0
    for fpath in all_files:
        try:
            if os.path.isfile(fpath):
                os.remove(fpath)
                removed_files += 1
        except Exception as exc:
            logger.warning("Failed to remove file %s: %s", fpath, exc)

    for dpath in all_dirs:
        try:
            if os.path.isdir(dpath):
                shutil.rmtree(dpath, ignore_errors=True)
        except Exception as exc:
            logger.warning("Failed to remove dir %s: %s", dpath, exc)

    logger.info(
        "Session #%s media cleanup: removed %d files.",
        session_id, removed_files,
    )
