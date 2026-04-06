"""
Post-delete signals that guarantee media files are removed from disk
whenever the database record disappears — whether via our service layer,
admin, cascade, or management command.
"""
import logging

from django.db.models.signals import post_delete
from django.dispatch import receiver

from services.storage import delete_file_field, delete_directory

logger = logging.getLogger(__name__)


@receiver(post_delete, sender="analysis.AnalysisJob")
def cleanup_analysis_job_files(sender, instance, **kwargs):
    """Remove result_video and result_video_poster when an AnalysisJob is deleted."""
    delete_file_field(instance, "result_video")
    delete_file_field(instance, "result_video_poster")


@receiver(post_delete, sender="analysis.FoulReviewJob")
def cleanup_foul_review_clips(sender, instance, **kwargs):
    """Remove the entire clips directory when a FoulReviewJob is deleted."""
    if instance.clips_dir:
        delete_directory(instance.clips_dir)


@receiver(post_delete, sender="analysis.MatchFoulIncident")
def cleanup_match_foul_clip(sender, instance, **kwargs):
    """Remove the clip file when a MatchFoulIncident is deleted."""
    delete_file_field(instance, "clip_file")
