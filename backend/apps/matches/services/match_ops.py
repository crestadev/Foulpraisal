"""
Match operational services — file cleanup and cascade logic.
"""
import logging
import os
import shutil

from django.conf import settings
from django.db import transaction

from services.storage import delete_file_field, delete_directory

logger = logging.getLogger(__name__)


def _collect_match_media_paths(match):
    """
    Walk every match-owned relation and collect absolute file paths and
    directories that should be removed from disk.

    Returns (files: list[str], dirs: list[str]).
    """
    media_root = str(settings.MEDIA_ROOT)
    files = []
    dirs = []

    def _add_field(instance, field_name):
        field = getattr(instance, field_name, None)
        if field and field.name:
            abs_path = os.path.join(media_root, field.name)
            if os.path.isfile(abs_path):
                files.append(abs_path)

    # 1. AnalysisJob result videos + posters
    for job in match.analysis_jobs.all():
        _add_field(job, "result_video")
        _add_field(job, "result_video_poster")

    # 2. FoulReviewJob clips directories
    for foul_job in match.foul_reviews.all():
        if foul_job.clips_dir and os.path.isdir(foul_job.clips_dir):
            dirs.append(foul_job.clips_dir)

    # 3. MatchFoulIncident clip files
    for incident in match.foul_incidents.all():
        _add_field(incident, "clip_file")

    # 4. Match source video
    _add_field(match, "video")

    # 5. Calibration frames directory (calibration_frames/{match_id}/)
    cal_dir = os.path.join(media_root, "calibration_frames", str(match.pk))
    if os.path.isdir(cal_dir):
        dirs.append(cal_dir)

    return files, dirs


def _delete_files_from_disk(files, dirs):
    """
    Best-effort removal of collected file paths and directories.
    Logs warnings on failure but never raises.
    """
    removed_files = 0
    removed_dirs = 0

    for fpath in files:
        try:
            if os.path.isfile(fpath):
                os.remove(fpath)
                removed_files += 1
        except Exception as exc:
            logger.warning("Failed to remove file %s: %s", fpath, exc)

    for dpath in dirs:
        try:
            if os.path.isdir(dpath):
                shutil.rmtree(dpath, ignore_errors=True)
                removed_dirs += 1
        except Exception as exc:
            logger.warning("Failed to remove directory %s: %s", dpath, exc)

    # Clean up empty parent directories up to MEDIA_ROOT
    media_root = os.path.abspath(str(settings.MEDIA_ROOT))
    all_parents = set()
    for p in files + dirs:
        parent = os.path.dirname(os.path.abspath(p))
        all_parents.add(parent)
    for parent in sorted(all_parents, key=len, reverse=True):
        while parent != media_root and parent.startswith(media_root + os.sep):
            try:
                if os.path.isdir(parent) and not os.listdir(parent):
                    os.rmdir(parent)
                    parent = os.path.dirname(parent)
                else:
                    break
            except OSError:
                break

    return removed_files, removed_dirs


def delete_match(match):
    """
    Permanently delete a match and all associated DB records + media files.

    Strategy (transaction-safe):
      1. Collect all owned file/directory paths while DB rows still exist.
      2. Delete match record inside an atomic transaction (cascades all
         related rows: AnalysisJob, FoulReviewJob, FoulCandidate,
         MatchFoulIncident, PitchCalibration, MatchEvent, PlayerLabel,
         PublicationRequest, MatchTeamAssignment, MatchPlayerAssignment).
      3. After successful commit, remove files from disk.

    Missing files are logged but never crash the operation.
    """
    match_id = match.pk

    # ── Step 1: Collect file paths while DB rows still exist ──
    files, dirs = _collect_match_media_paths(match)
    logger.info(
        "Match #%d media inventory: %d files, %d directories",
        match_id, len(files), len(dirs),
    )

    # ── Step 2: Delete DB records atomically ──
    with transaction.atomic():
        match.delete()

    logger.info("Deleted match #%d from database.", match_id)

    # ── Step 3: Remove files from disk (post-commit) ──
    removed_files, removed_dirs = _delete_files_from_disk(files, dirs)
    logger.info(
        "Match #%d media cleanup: removed %d files, %d directories.",
        
        match_id, removed_files, removed_dirs,
    )

