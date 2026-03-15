"""
Service layer for match operations.
Keeps file-cleanup and cascade logic out of views.
"""
import logging
from django.db import transaction

logger = logging.getLogger(__name__)


def delete_match(match):
    """
    Permanently delete a match and all associated files.

    Removes:
      - All related AnalysisJob records and their result_video files
      - The original uploaded match video file
      - The Match database record
    """
    # 1. Clean up analysis job files
    for job in match.analysis_jobs.all():
        _delete_file_field(job, "result_video")
        job.delete()

    # 2. Clean up the original uploaded video
    _delete_file_field(match, "video")

    # 3. Delete the match record
    match_id = match.pk
    match.delete()

    logger.info("Deleted match #%d and all associated files.", match_id)


def _delete_file_field(instance, field_name):
    """Safely delete a FileField's backing file from storage."""
    field = getattr(instance, field_name, None)
    if field and field.name:
        try:
            storage = field.storage
            name = field.name
            if storage.exists(name):
                storage.delete(name)
                logger.info("Deleted file: %s", name)
        except Exception as exc:
            logger.warning("Could not delete file %s: %s", field.name, exc)
