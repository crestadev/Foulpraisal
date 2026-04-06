"""
Post-delete signals for live_mode models.

Guarantee that media files are removed from disk when a LiveSession or
LiveIncident record is deleted — whether via our service layer, admin
panel, cascade, or management command.

These are safety-net signals: the storage_service already handles media
cleanup in the explicit delete workflows, but these signals catch cascade
deletions (e.g., when an organization is deleted via on_delete=CASCADE).
"""
import logging
import os
import shutil

from django.conf import settings
from django.db.models.signals import post_delete
from django.dispatch import receiver

logger = logging.getLogger(__name__)


@receiver(post_delete, sender="live_mode.LiveIncident")
def cleanup_live_incident_media(sender, instance, **kwargs):
    """Remove clip file and incident media directory."""
    media_root = str(settings.MEDIA_ROOT)

    if instance.clip_file and instance.clip_file.name:
        clip_path = os.path.join(media_root, str(instance.clip_file))
        try:
            if os.path.isfile(clip_path):
                os.remove(clip_path)
        except Exception as exc:
            logger.warning("Failed to remove incident clip %s: %s", clip_path, exc)

    # Incident media directory
    try:
        from .utils.media_paths import incident_media_dir
        session_pk = getattr(instance, "_session_pk", None) or (
            instance.live_session_id
        )
        if session_pk:
            inc_dir = incident_media_dir(session_pk, instance.pk)
            if inc_dir.is_dir():
                shutil.rmtree(str(inc_dir), ignore_errors=True)
    except Exception as exc:
        logger.warning("Failed to remove incident media dir: %s", exc)


@receiver(post_delete, sender="live_mode.LiveSession")
def cleanup_live_session_media(sender, instance, **kwargs):
    """Remove full recording file and entire session media directory."""
    media_root = str(settings.MEDIA_ROOT)

    if instance.full_recording_file and instance.full_recording_file.name:
        rec_path = os.path.join(media_root, str(instance.full_recording_file))
        try:
            if os.path.isfile(rec_path):
                os.remove(rec_path)
        except Exception as exc:
            logger.warning("Failed to remove session recording %s: %s", rec_path, exc)

    # Entire session media directory
    try:
        from .utils.media_paths import session_media_dir
        sess_dir = session_media_dir(instance.pk)
        if sess_dir.is_dir():
            shutil.rmtree(str(sess_dir), ignore_errors=True)
    except Exception as exc:
        logger.warning("Failed to remove session media dir: %s", exc)
