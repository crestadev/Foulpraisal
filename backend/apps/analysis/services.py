"""
Service layer for analysis jobs.
Keeps business logic out of views.
"""
import logging
import os
import shutil
import subprocess
import threading
from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.utils import timezone

from apps.matches.models import Match
from apps.matches.services.match_lifecycle_service import transition_status
from .models import AnalysisJob, FoulReviewJob, FoulCandidate, PitchCalibration
from services.ai_integration import run_ai_pipeline
from services.foul_integration import run_foul_pipeline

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
    transition_status(match, Match.Status.PROCESSING)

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

        job.match.refresh_from_db()
        transition_status(job.match, Match.Status.COMPLETED)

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

        job.match.refresh_from_db()
        transition_status(job.match, Match.Status.FAILED)


# ─── Foul Review Pipeline ─────────────────────────────────────────

# Weighted progress ranges for pipeline stages
_STAGE_WEIGHTS = {
    "initialising": (0, 2),
    "extraction":   (2, 45),
    "scoring":      (45, 95),
    "finalising":   (95, 99),
    "completed":    (100, 100),
}

_STAGE_LABELS = {
    "initialising": "Initialising pipeline",
    "extraction":   "Extracting candidate clips",
    "scoring":      "Scoring candidate incidents",
    "finalising":   "Finalising results",
    "completed":    "Foul review complete",
}


def _compute_weighted_percent(stage: str, processed: int, total: int) -> int:
    """Map per-stage fraction to a weighted overall percentage."""
    lo, hi = _STAGE_WEIGHTS.get(stage, (0, 100))
    if total <= 0 or processed <= 0:
        return lo
    frac = min(processed / total, 1.0)
    return int(lo + frac * (hi - lo))


def _compute_eta(stage_started: timezone.datetime, processed: int, total: int):
    """Estimate seconds remaining for the current stage.

    Returns None when there isn't enough data for a meaningful estimate.
    """
    if processed < 3 or total <= 0 or stage_started is None:
        return None
    elapsed = (timezone.now() - stage_started).total_seconds()
    if elapsed <= 0:
        return None
    avg_per_item = elapsed / processed
    remaining = (total - processed) * avg_per_item
    return max(round(remaining, 1), 0)


def _find_ffmpeg() -> str | None:
    """Return the path to ffmpeg if available, else None."""
    return shutil.which("ffmpeg")


def _reencode_clips_to_h264(output_dir: str, candidates: list):
    """Re-encode clips from MPEG-4 Part 2 (mp4v) to H.264 for browser playback.

    cv2.VideoWriter writes mp4v codec which is NOT supported by HTML5 <video>.
    This post-processing step converts clips to H.264 (libx264) so they play
    natively in all modern browsers.

    If ffmpeg is not installed the clips are left as-is and the frontend
    falls back to showing the match video at the incident timestamp.
    """
    ffmpeg = _find_ffmpeg()
    if not ffmpeg:
        logger.warning("ffmpeg not found — skipping clip re-encode. "
                       "Install ffmpeg for browser-playable clip previews.")
        return

    clips_dir = os.path.join(output_dir, "clips")
    if not os.path.isdir(clips_dir):
        return

    converted = 0
    for candidate in candidates:
        clip_path = candidate.get("clip_path", "")
        if not clip_path or not os.path.isfile(clip_path):
            continue

        tmp_path = clip_path + ".tmp.mp4"
        try:
            proc = subprocess.run(
                [
                    ffmpeg, "-y",
                    "-i", clip_path,
                    "-c:v", "libx264",
                    "-preset", "fast",
                    "-crf", "23",
                    "-movflags", "+faststart",
                    "-an",          # clips are short, drop audio
                    tmp_path,
                ],
                capture_output=True, text=True, timeout=60,
            )
            if proc.returncode == 0 and os.path.isfile(tmp_path):
                os.replace(tmp_path, clip_path)
                converted += 1
            else:
                logger.warning("ffmpeg failed for %s: %s", clip_path, proc.stderr[:500])
                if os.path.exists(tmp_path):
                    os.remove(tmp_path)
        except Exception as e:
            logger.warning("Clip re-encode error for %s: %s", clip_path, e)
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    if converted:
        logger.info("Re-encoded %d/%d clips to H.264", converted, len(candidates))


# ─── Review Clip Generation ─────────────────────────────────────
# The model infers on short 3-second windows but humans need more
# context to judge an incident.  Generate a separate "review clip"
# for each candidate with padding around the detected anchor.
#
# Padding: 3 s before anchor start, 4 s after anchor end → ~10 s clip.
# Clamped to [0, video_duration].

_REVIEW_PAD_BEFORE = 3.0   # seconds of context before anchor start
_REVIEW_PAD_AFTER  = 4.0   # seconds of context after anchor end


def _generate_review_clips(video_path: str, output_dir: str, merged: list, video_duration: float | None = None):
    """Generate longer review clips with context around each candidate anchor.

    Writes clips to ``<output_dir>/review_clips/`` and updates each dict
    in *merged* in-place with ``review_clip_path``.
    """
    ffmpeg = _find_ffmpeg()
    if not ffmpeg:
        logger.warning("ffmpeg not found — skipping review clip generation.")
        return

    review_dir = os.path.join(output_dir, "review_clips")
    os.makedirs(review_dir, exist_ok=True)

    generated = 0
    for cand in merged:
        start = cand.get("start_time_s")
        end = cand.get("end_time_s")
        if start is None or end is None:
            continue

        review_start = max(start - _REVIEW_PAD_BEFORE, 0.0)
        review_end = end + _REVIEW_PAD_AFTER
        if video_duration and review_end > video_duration:
            review_end = video_duration
        duration = review_end - review_start
        if duration < 1.0:
            continue

        iid = cand.get("incident_id", f"cand_{generated:04d}")
        out_path = os.path.join(review_dir, f"{iid}_review.mp4")

        try:
            proc = subprocess.run(
                [
                    ffmpeg, "-y",
                    "-ss", f"{review_start:.3f}",
                    "-i", video_path,
                    "-t", f"{duration:.3f}",
                    "-c:v", "libx264",
                    "-preset", "fast",
                    "-crf", "23",
                    "-movflags", "+faststart",
                    "-an",
                    "-loglevel", "error",
                    out_path,
                ],
                capture_output=True, text=True, timeout=120,
            )
            if proc.returncode == 0 and os.path.isfile(out_path) and os.path.getsize(out_path) > 0:
                cand["review_clip_path"] = str(Path(out_path).resolve())
                cand["review_clip_start_s"] = round(review_start, 3)
                cand["review_clip_end_s"] = round(review_end, 3)
                generated += 1
            else:
                logger.warning("Review clip failed for %s: %s", iid, proc.stderr[:300])
                if os.path.exists(out_path):
                    os.remove(out_path)
        except Exception as e:
            logger.warning("Review clip error for %s: %s", iid, e)
            if os.path.exists(out_path):
                os.remove(out_path)

    if generated:
        logger.info("Generated %d/%d review clips (%.0fs before + %.0fs after anchor)",
                     generated, len(merged), _REVIEW_PAD_BEFORE, _REVIEW_PAD_AFTER)


def _create_foul_candidates(job: FoulReviewJob, merged: list):
    """Create FoulCandidate rows from pipeline results, sorted by prob_foul descending."""
    # Delete any leftover candidates from a previous run of the same job
    job.candidates.all().delete()

    # Sort by foul probability descending for ranking
    sorted_results = sorted(merged, key=lambda c: c.get("prob_foul") or 0, reverse=True)

    candidates = []
    for rank, c in enumerate(sorted_results, start=1):
        candidates.append(FoulCandidate(
            foul_review_job=job,
            match=job.match,
            incident_id=c.get("incident_id", ""),
            rank=rank,
            start_time_s=c.get("start_time_s", 0),
            end_time_s=c.get("end_time_s", 0),
            duration_s=c.get("duration_s", 0),
            prob_foul=c.get("prob_foul"),
            prob_no_foul=c.get("prob_no_foul"),
            predicted_label=c.get("predicted_label", ""),
            clip_path=c.get("clip_path", ""),
            review_clip_path=c.get("review_clip_path", ""),
            review_clip_start_s=c.get("review_clip_start_s"),
            review_clip_end_s=c.get("review_clip_end_s"),
        ))
    if candidates:
        FoulCandidate.objects.bulk_create(candidates)
    logger.info("[FoulReview job=%d] Persisted %d FoulCandidate rows", job.pk, len(candidates))


def backfill_foul_candidates(job: FoulReviewJob):
    """Backfill FoulCandidate rows from result_json for pre-existing completed jobs."""
    if job.candidates.exists():
        return
    merged = job.result_json
    if not merged or not isinstance(merged, list):
        return
    _create_foul_candidates(job, merged)


def start_foul_review(match: Match, user, window_s=3.0, stride_s=1.5, threshold=0.5) -> FoulReviewJob:
    """Create a FoulReviewJob and launch the foul pipeline in a background thread."""
    active = match.foul_reviews.filter(status__in=["pending", "running"]).exists()
    if active:
        raise ValueError("A foul review is already running for this match.")

    job = FoulReviewJob.objects.create(
        match=match,
        requested_by=user,
        window_s=window_s,
        stride_s=stride_s,
        threshold=threshold,
    )

    thread = threading.Thread(target=_run_foul_review, args=(job.pk,), daemon=True)
    thread.start()
    return job


def _run_foul_review(job_id: int):
    """Background worker — runs the foul pipeline and updates the job."""
    job = FoulReviewJob.objects.get(pk=job_id)
    job.status = FoulReviewJob.Status.RUNNING
    job.started_at = timezone.now()
    job.stage = "initialising"
    job.stage_label = _STAGE_LABELS["initialising"]
    job.progress = 1
    job.save(update_fields=["status", "started_at", "stage", "stage_label", "progress"])
    logger.info("[FoulReview job=%d] Started — match=%d", job_id, job.match_id)

    # Track current stage for ETA calculation
    _current_stage = {"name": "initialising", "started_at": timezone.now()}

    class _CancelledError(Exception):
        """Raised when the worker detects a cancel request."""

    def _check_cancel():
        """Re-read the cancel flag from DB and raise if set."""
        job.refresh_from_db()
        if job.cancel_requested:
            raise _CancelledError("Foul review cancelled by user")

    def on_progress(stage: str, processed: int, total: int, message: str):
        nonlocal _current_stage
        _check_cancel()

        # Detect stage change → reset ETA tracking
        if stage != _current_stage["name"]:
            logger.info("[FoulReview job=%d] Stage change: %s → %s", job_id, _current_stage["name"], stage)
            _current_stage = {"name": stage, "started_at": timezone.now()}
            job.stage_started_at = _current_stage["started_at"]

        pct = _compute_weighted_percent(stage, processed, total)
        # Never go backward
        pct = max(pct, job.progress)

        eta = _compute_eta(_current_stage["started_at"], processed, total)

        job.progress = pct
        job.stage = stage
        job.stage_label = _STAGE_LABELS.get(stage, message)
        job.step_message = message
        job.processed_items = processed
        job.total_items = total
        job.eta_seconds = eta
        job.save(update_fields=[
            "progress", "stage", "stage_label", "step_message",
            "processed_items", "total_items", "eta_seconds",
            "stage_started_at",
        ])

    # Create output directory inside media for serving clips
    output_dir = os.path.join(
        str(Path(settings.MEDIA_ROOT) / "foul_reviews"),
        f"match_{job.match_id}",
        f"job_{job.pk}",
    )
    os.makedirs(output_dir, exist_ok=True)

    try:
        video_path = job.match.video.path

        result = run_foul_pipeline(
            video_path=video_path,
            output_dir=output_dir,
            window_s=job.window_s,
            stride_s=job.stride_s,
            threshold=job.threshold,
            progress_callback=on_progress,
        )

        # Final cancel check before committing results
        _check_cancel()

        merged = result.get("merged_results", [])
        extraction_meta = result.get("extraction_meta")

        # Re-encode clips from MPEG-4 Part 2 (mp4v) to H.264 for browser
        # playback.  cv2.VideoWriter uses mp4v which is not HTML5-compatible.
        _reencode_clips_to_h264(output_dir, merged)

        # Generate longer review clips with context padding for human review.
        # Model clips stay at 3 s; review clips get ~10 s of context.
        video_dur = None
        if extraction_meta:
            vi = extraction_meta.get("video_info") or {}
            video_dur = vi.get("duration_s")
        _generate_review_clips(video_path, output_dir, merged, video_dur)

        fouls_count = sum(1 for r in merged if r.get("predicted_label") == "foul")

        job.refresh_from_db()
        if job.cancel_requested:
            raise _CancelledError("Foul review cancelled by user")

        job.status = FoulReviewJob.Status.COMPLETED
        job.progress = 100
        job.stage = "completed"
        job.stage_label = _STAGE_LABELS["completed"]
        job.step_message = "Foul review complete"
        job.processed_items = len(merged)
        job.total_items = len(merged)
        job.eta_seconds = 0
        job.result_json = merged
        job.extraction_meta = extraction_meta
        job.candidates_count = len(merged)
        job.fouls_count = fouls_count
        job.clips_dir = output_dir
        job.completed_at = timezone.now()
        job.save(update_fields=[
            "status", "progress", "stage", "stage_label", "step_message",
            "processed_items", "total_items", "eta_seconds",
            "result_json", "extraction_meta",
            "candidates_count", "fouls_count", "clips_dir",
            "completed_at",
        ])

        # Persist individual FoulCandidate rows for review persistence
        _create_foul_candidates(job, merged)

        logger.info("[FoulReview job=%d] Completed — %d candidates, %d fouls", job_id, len(merged), fouls_count)

    except _CancelledError:
        logger.info("[FoulReview job=%d] Cancelled by user", job_id)
        try:
            job.refresh_from_db()
        except Exception:
            job = FoulReviewJob.objects.get(pk=job_id)
        job.status = FoulReviewJob.Status.CANCELLED
        job.cancelled_at = timezone.now()
        job.step_message = "Foul review cancelled"
        job.stage = "cancelled"
        job.stage_label = "Cancelled"
        job.eta_seconds = None
        job.completed_at = timezone.now()
        job.save(update_fields=[
            "status", "cancelled_at", "step_message", "stage",
            "stage_label", "eta_seconds", "completed_at",
        ])
        # Clean up partial clips — do not publish incomplete results
        _cleanup_partial_output(output_dir)

    except Exception as exc:
        logger.exception("[FoulReview job=%d] Failed with error", job_id)
        try:
            job.refresh_from_db()
        except Exception:
            job = FoulReviewJob.objects.get(pk=job_id)
        if job.status not in (
            FoulReviewJob.Status.COMPLETED,
            FoulReviewJob.Status.FAILED,
            FoulReviewJob.Status.CANCELLED,
        ):
            job.status = FoulReviewJob.Status.FAILED
            job.error_message = str(exc)[:2000]
            job.completed_at = timezone.now()
            job.save(update_fields=["status", "error_message", "completed_at"])

    finally:
        # Terminal-state guarantee: if the job is somehow still "running"
        # after exiting the try/except, force it to FAILED so the frontend
        # never sees an eternally-stuck job.
        try:
            job_check = FoulReviewJob.objects.get(pk=job_id)
            if job_check.status in (FoulReviewJob.Status.PENDING, FoulReviewJob.Status.RUNNING):
                logger.error("[FoulReview job=%d] Safety net: job still '%s' after worker exit — forcing FAILED", job_id, job_check.status)
                job_check.status = FoulReviewJob.Status.FAILED
                job_check.error_message = "Pipeline worker exited without setting a terminal status."
                job_check.completed_at = timezone.now()
                job_check.save(update_fields=["status", "error_message", "completed_at"])
        except Exception:
            logger.exception("[FoulReview job=%d] Safety-net DB check itself failed", job_id)


def _cleanup_partial_output(output_dir: str):
    """Remove partial clips directory after cancellation."""
    from services.storage import delete_directory
    if output_dir:
        delete_directory(output_dir)
