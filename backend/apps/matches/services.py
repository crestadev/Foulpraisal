"""
Service layer for match operations.
Keeps file-cleanup and cascade logic out of views.
"""
import logging

from services.storage import delete_file_field, delete_directory

logger = logging.getLogger(__name__)


def delete_match(match):
    """
    Permanently delete a match and all associated files.

    Removes:
      - AnalysisJob result_video and result_video_poster files
      - FoulReviewJob clips directories (clips_dir)
      - The original uploaded match video file
      - The Match database record (cascades remaining DB rows)
    """
    # 1. Clean up analysis job files
    for job in match.analysis_jobs.all():
        delete_file_field(job, "result_video")
        delete_file_field(job, "result_video_poster")

    # 2. Clean up foul review clips directories
    for foul_job in match.foul_reviews.all():
        if foul_job.clips_dir:
            delete_directory(foul_job.clips_dir)

    # 3. Clean up the original uploaded video
    delete_file_field(match, "video")

    # 4. Delete the match record (cascades AnalysisJob, FoulReviewJob, etc.)
    match_id = match.pk
    match.delete()

    logger.info("Deleted match #%d and all associated files.", match_id)