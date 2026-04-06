"""
Post-delete signals for Match models: remove media files from disk
when records are deleted by cascade or direct deletion.
"""
import logging
import os
import shutil

from django.conf import settings
from django.db.models.signals import post_delete
from django.dispatch import receiver

from services.storage import delete_file_field

logger = logging.getLogger(__name__)


@receiver(post_delete, sender="matches.Match")
def cleanup_match_video_on_delete(sender, instance, **kwargs):
    """Remove the uploaded match video when the Match row is deleted."""
    delete_file_field(instance, "video")


@receiver(post_delete, sender="matches.Match")
def cleanup_match_calibration_frames(sender, instance, **kwargs):
    """Remove cached calibration frame images for this match."""
    cal_dir = os.path.join(str(settings.MEDIA_ROOT), "calibration_frames", str(instance.pk))
    if os.path.isdir(cal_dir):
        try:
            shutil.rmtree(cal_dir, ignore_errors=True)
            logger.info("Removed calibration_frames for match #%s", instance.pk)
        except Exception as exc:
            logger.warning("Failed to remove calibration_frames for match #%s: %s", instance.pk, exc)
