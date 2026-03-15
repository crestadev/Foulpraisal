"""
Service layer for analysis jobs.
Keeps business logic out of views.
"""
import logging
import os
import shutil
import threading
from pathlib import Path

from django.core.files import File
from django.utils import timezone

from apps.matches.models import Match
from .models import AnalysisJob, PitchCalibration
from services.ai_integration import run_ai_pipeline

logger = logging.getLogger(__name__)


def start_analysis(match: Match, user) -> AnalysisJob:
    """
    Create an AnalysisJob and launch the AI pipeline in a background thread.
    Returns the job immediately so the view can respond.
    """
    # Prevent duplicate active jobs
    active = match.analysis_jobs.filter(status__in=["pending", "running"]).exists()
    if active:
        raise ValueError("An analysis is already running for this match.")

    job = AnalysisJob.objects.create(match=match, requested_by=user)
    match.status = Match.Status.PROCESSING
    match.save(update_fields=["status"])

    thread = threading.Thread(target=_run_job, args=(job.pk,), daemon=True)
    thread.start()
    return job


def _run_job(job_id: int):
    """Background worker — runs the AI pipeline and updates the job."""
    job = AnalysisJob.objects.get(pk=job_id)
    job.status = AnalysisJob.Status.RUNNING
    job.started_at = timezone.now()
    job.save(update_fields=["status", "started_at"])

    def on_progress(pct: int, message: str):
        # Re-read to check for cancellation
        job.refresh_from_db()
        if job.status == AnalysisJob.Status.CANCELLED:
            raise RuntimeError("Cancelled")
        job.progress = pct
        job.step_message = message
        job.save(update_fields=["progress", "step_message"])

    try:
        video_path = job.match.video.path

        # Load pitch calibration if saved for this match
        calibration_data = None
        try:
            cal = job.match.pitch_calibration
            if cal.is_valid and cal.image_points and cal.pitch_points:
                calibration_data = {
                    "image_points": cal.image_points,
                    "pitch_points": cal.pitch_points,
                    "court_width": cal.court_width,
                    "court_length": cal.court_length,
                }
        except PitchCalibration.DoesNotExist:
            pass

        result = run_ai_pipeline(
            video_path,
            progress_callback=on_progress,
            calibration_data=calibration_data,
        )

        job.refresh_from_db()
        if job.status == AnalysisJob.Status.CANCELLED:
            return

        # Save annotated video to media storage if the pipeline produced one
        output_video_path = result.pop("_output_video_path", None)
        if output_video_path and os.path.isfile(output_video_path):
            p = Path(output_video_path)
            size = p.stat().st_size
            logger.info("Storing result video: %s (%d bytes)", p, size)
            if size > 0:
                with open(p, "rb") as vf:
                    job.result_video.save(p.name, File(vf), save=False)
            else:
                logger.warning("Skipping empty video file: %s", p)

        # Save poster thumbnail if the pipeline produced one
        poster_path = result.pop("_output_poster_path", None)
        if poster_path and os.path.isfile(poster_path):
            p = Path(poster_path)
            size = p.stat().st_size
            logger.info("Storing poster thumbnail: %s (%d bytes)", p, size)
            if size > 0:
                with open(p, "rb") as pf:
                    job.result_video_poster.save(p.name, File(pf), save=False)
            else:
                logger.warning("Skipping empty poster file: %s", p)

        job.status = AnalysisJob.Status.COMPLETED
        job.progress = 100
        job.step_message = "Analysis complete"
        job.result_json = result
        job.completed_at = timezone.now()
        job.save(update_fields=[
            "status", "progress", "step_message",
            "result_json", "result_video", "result_video_poster", "completed_at",
        ])

        job.match.status = Match.Status.COMPLETED
        job.match.save(update_fields=["status"])

        # Clean up the temporary output directory now that files are saved
        _tmp_dir = result.pop("_output_dir", None)
        if _tmp_dir and os.path.isdir(_tmp_dir):
            shutil.rmtree(_tmp_dir, ignore_errors=True)

    except Exception as exc:
        job.refresh_from_db()
        if job.status == AnalysisJob.Status.CANCELLED:
            return
        job.status = AnalysisJob.Status.FAILED
        job.error_message = str(exc)
        job.completed_at = timezone.now()
        job.save(update_fields=["status", "error_message", "completed_at"])

        job.match.status = Match.Status.FAILED
        job.match.save(update_fields=["status"])
