"""
Incident service — create incidents, process clips, run AI.

Single processing path:
  Recording snapshot → ffmpeg -ss/-t extract → validate → AI → ready

During live: frontend uploads a recording snapshot (all accumulated master
recorder chunks as one blob). Backend extracts the incident clip from it.
On session stop: full recording is uploaded and any remaining CAPTURED
incidents are processed from it.
"""
import logging
import threading
import time
from pathlib import Path

from django.conf import settings
from django.utils import timezone

from ..models import LiveSession, LiveIncident, LiveTriggerLog
from ..utils.constants import (
    PRE_TRIGGER_SECONDS,
    POST_TRIGGER_SECONDS,
    STAGE_UPLOADING,
    STAGE_ASSEMBLING,
    STAGE_TRANSCODING,
    STAGE_INFERENCE,
    STAGE_FINALIZING,
)
from ..utils.media_paths import incident_clip_upload_path
from ..utils.ffmpeg_utils import extract_clip, probe_duration, validate_clip

logger = logging.getLogger(__name__)


def create_incident(session, offset_seconds=None, trigger_reason=""):
    """Create a LiveIncident for a manual trigger."""
    if session.status not in (LiveSession.Status.RUNNING, LiveSession.Status.STREAM_READY):
        return None, f"Session is not running (status: {session.status})."

    now = timezone.now()
    if offset_seconds is None and session.started_at:
        offset_seconds = (now - session.started_at).total_seconds()

    incident = LiveIncident.objects.create(
        live_session=session,
        incident_timestamp=now,
        offset_seconds=offset_seconds,
        pre_trigger_seconds=PRE_TRIGGER_SECONDS,
        post_trigger_seconds=POST_TRIGGER_SECONDS,
        trigger_type="manual",
        trigger_reason=trigger_reason,
        intended_clip_duration_seconds=PRE_TRIGGER_SECONDS + POST_TRIGGER_SECONDS,
        status=LiveIncident.Status.CAPTURED,
    )
    LiveTriggerLog.objects.create(
        live_incident=incident,
        raw_trigger_data={
            "offset_seconds": offset_seconds,
            "trigger_reason": trigger_reason,
            "pre_trigger_seconds": PRE_TRIGGER_SECONDS,
            "post_trigger_seconds": POST_TRIGGER_SECONDS,
        },
    )
    logger.info("Created LiveIncident %s for session %s", incident.pk, session.pk)
    return incident, None


def _update_progress(incident, status, stage, percent, error="", warning=""):
    """Update incident processing progress."""
    incident.status = status
    incident.processing_stage = stage
    incident.progress_percent = percent
    if error:
        incident.processing_error = error
    if warning:
        incident.processing_warning = warning
    incident.save(update_fields=[
        "status", "processing_stage", "progress_percent",
        "processing_error", "processing_warning", "updated_at",
    ])


def process_incident_from_recording(incident, recording_path):
    """
    Extract incident clip from the full session recording using ffmpeg.

    Pipeline: full_recording → ffmpeg -ss/-t extract → MP4 clip → validate → AI → finalize.
    Used as fallback for incidents not processed from segments.

    recording_path: absolute path to the full session recording file.
    """
    session = incident.live_session
    timings = {}
    t0 = time.monotonic()

    try:
        # ── Stage 1: Validate recording ─────────────────────────────────
        _update_progress(
            incident, LiveIncident.Status.UPLOADING, "locating_recording",
            STAGE_UPLOADING[0]
        )

        rec = Path(recording_path)
        if not rec.is_file():
            _update_progress(
                incident, LiveIncident.Status.FAILED, "locating_recording", 0,
                error="Full recording file not found."
            )
            return

        timings["recording_located"] = round(time.monotonic() - t0, 3)
        _update_progress(
            incident, LiveIncident.Status.UPLOADING, "locating_recording",
            STAGE_UPLOADING[1]
        )

        # ── Stage 2: Extract clip from recording ───────────────────────
        _update_progress(
            incident, LiveIncident.Status.ASSEMBLING_CLIP, "extracting_clip",
            STAGE_ASSEMBLING[0]
        )

        pre = incident.pre_trigger_seconds or PRE_TRIGGER_SECONDS
        post = incident.post_trigger_seconds or POST_TRIGGER_SECONDS
        offset = incident.offset_seconds or 0

        start = max(0, offset - pre)
        duration = pre + post

        rel_path = incident_clip_upload_path(session.pk, incident.pk)
        clip_path = Path(settings.MEDIA_ROOT) / rel_path
        clip_path.parent.mkdir(parents=True, exist_ok=True)

        ok = extract_clip(str(rec), str(clip_path), start, duration)
        if not ok:
            _update_progress(
                incident, LiveIncident.Status.FAILED, "extracting_clip", 0,
                error="ffmpeg clip extraction failed."
            )
            return

        incident.clip_processing_mode = "extracted"
        timings["extraction_done"] = round(time.monotonic() - t0, 3)

        _update_progress(
            incident, LiveIncident.Status.ASSEMBLING_CLIP, "extracting_clip",
            STAGE_ASSEMBLING[1]
        )

        # ── Stage 3: Strict clip validation ─────────────────────────────
        _update_progress(
            incident, LiveIncident.Status.TRANSCODING, "validating_clip",
            STAGE_TRANSCODING[0]
        )

        expected_duration = pre + post
        clip_ok, actual_duration, validation_msg = validate_clip(
            str(clip_path), expected_duration
        )

        incident.clip_file.name = rel_path
        incident.actual_clip_duration_seconds = actual_duration
        incident.save(update_fields=[
            "clip_file", "clip_processing_mode",
            "actual_clip_duration_seconds", "updated_at",
        ])

        if not clip_ok:
            _update_progress(
                incident, LiveIncident.Status.FAILED, "validating_clip", 0,
                error=f"Clip validation failed: {validation_msg}"
            )
            return

        timings["validation_done"] = round(time.monotonic() - t0, 3)
        _update_progress(
            incident, LiveIncident.Status.TRANSCODING, "validating_clip",
            STAGE_TRANSCODING[1]
        )

        # ── Stage 4: AI Inference ───────────────────────────────────────
        _update_progress(
            incident, LiveIncident.Status.RUNNING_INFERENCE, "running_inference",
            STAGE_INFERENCE[0]
        )
        try:
            ai_result = _run_ai_inference(str(clip_path))
            prediction = ai_result.get("prediction", "")
            scene_validation = ai_result.get("scene_validation")
            confidence_flags = ai_result.get("confidence_flags", [])

            if prediction == "invalid_scene":
                # Clip failed football scene validation — do NOT store a foul probability
                incident.ai_label = "invalid_scene"
                incident.ai_score = None  # No probability — clip is out-of-domain
                incident.ai_explanation_type = "scene_rejected"
                incident.ai_metadata = {
                    "scene_validation": scene_validation,
                    "rejection_reason": scene_validation.get("reason", "Non-football content detected.") if scene_validation else "Non-football content detected.",
                }
                incident.processing_warning = (
                    (incident.processing_warning or "")
                    + " Clip failed football scene validation: AI foul analysis was not run."
                ).strip()
                incident.save(update_fields=[
                    "ai_score", "ai_label", "ai_explanation_type",
                    "ai_metadata", "processing_warning", "updated_at",
                ])
            else:
                # Normal foul/no_foul or error result
                incident.ai_score = ai_result.get("probability")
                incident.ai_label = prediction
                incident.ai_explanation_type = "clip_level"
                incident.ai_metadata = {
                    "logit": ai_result.get("logit"),
                    "threshold": ai_result.get("threshold"),
                    "num_views": ai_result.get("num_views"),
                    "confidence_flags": confidence_flags,
                    "scene_validation": scene_validation,
                }
                incident.ai_anchor_seconds = pre  # anchor at the trigger point

                # Add warning for confidence issues
                if confidence_flags:
                    flag_msgs = []
                    if "extreme_logit" in confidence_flags:
                        flag_msgs.append("Model confidence may be unreliable (extreme logit).")
                    if "low_confidence" in confidence_flags:
                        flag_msgs.append("Low-confidence prediction — near decision boundary.")
                    warning_text = " ".join(flag_msgs)
                    incident.processing_warning = (
                        (incident.processing_warning or "") + " " + warning_text
                    ).strip()

                incident.save(update_fields=[
                    "ai_score", "ai_label", "ai_anchor_seconds",
                    "ai_explanation_type", "ai_metadata",
                    "processing_warning", "updated_at",
                ])
        except Exception as exc:
            logger.error("AI inference failed for incident %s: %s", incident.pk, exc)
            incident.processing_warning = (
                (incident.processing_warning or "")
                + f" AI inference failed: {exc}"
            ).strip()
            incident.save(update_fields=["processing_warning", "updated_at"])

        timings["inference_done"] = round(time.monotonic() - t0, 3)
        _update_progress(
            incident, LiveIncident.Status.RUNNING_INFERENCE, "running_inference",
            STAGE_INFERENCE[1]
        )

        # ── Stage 5: Finalize ──────────────────────────────────────────
        _update_progress(
            incident, LiveIncident.Status.FINALIZING, "finalizing",
            STAGE_FINALIZING[0]
        )

        timings["total"] = round(time.monotonic() - t0, 3)

        # Store timings in ai_metadata
        meta = incident.ai_metadata or {}
        meta["stage_timings"] = timings
        incident.ai_metadata = meta
        incident.save(update_fields=["ai_metadata", "updated_at"])

        _update_progress(
            incident, LiveIncident.Status.READY_FOR_REVIEW, "ready_for_review",
            100
        )
        logger.info(
            "Incident %s is ready for review (recording). Timings: %s",
            incident.pk, timings,
        )

    except Exception as exc:
        logger.exception("Incident processing failed for %s", incident.pk)
        _update_progress(
            incident, LiveIncident.Status.FAILED, "failed", 0,
            error=str(exc)
        )


def process_session_incidents(session):
    """
    Process all unprocessed incidents for a session.
    Called after full recording is uploaded on session stop.
    Each incident is processed in its own background thread.
    """
    if not session.full_recording_file:
        logger.warning(
            "Session %s has no full recording — cannot process incidents.",
            session.pk,
        )
        return

    recording_path = str(
        Path(settings.MEDIA_ROOT) / str(session.full_recording_file)
    )

    # Only pick up incidents that never started processing.
    # Incidents already being processed from segments (UPLOADING+) are left alone.
    incidents = session.incidents.filter(
        status=LiveIncident.Status.CAPTURED,
    )

    for incident in incidents:
        thread = threading.Thread(
            target=process_incident_from_recording,
            args=(incident, recording_path),
            daemon=True,
        )
        thread.start()

    logger.info(
        "Launched processing for %d incidents in session %s.",
        incidents.count(), session.pk,
    )


def start_incident_processing(incident, recording_snapshot_path):
    """Launch clip processing from a recording snapshot in a background thread."""
    thread = threading.Thread(
        target=process_incident_from_recording,
        args=(incident, recording_snapshot_path),
        daemon=True,
    )
    thread.start()
    logger.info(
        "Started snapshot processing for incident %s from %s.",
        incident.pk, recording_snapshot_path,
    )


def _run_ai_inference(clip_path: str) -> dict:
    """
    Invoke the foul detector via subprocess (ai/venv).
    Keeps backend and AI environments strictly separate.
    """
    import subprocess as sp
    import json

    python_exe = str(Path(settings.AI_PYTHON_EXE))
    foul_dir = str(Path(settings.AI_FOUL_DIR))

    # Use ai/live_mode/run_inference.py as the entry point
    inference_script = str(
        Path(settings.AI_DIR) / "live_mode" / "run_inference.py"
    )

    cmd = [
        python_exe,
        inference_script,
        "--clip", clip_path,
    ]

    logger.info("Running AI inference: %s", " ".join(cmd))

    result = sp.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=120,
        cwd=foul_dir,
    )

    if result.returncode != 0:
        # run_inference.py writes JSON errors to stdout, not stderr
        error_detail = ""
        stdout = result.stdout.strip()
        for line in reversed(stdout.splitlines()):
            line = line.strip()
            if line.startswith("{"):
                try:
                    parsed = json.loads(line)
                    error_detail = parsed.get("error", "")
                except (json.JSONDecodeError, TypeError):
                    pass
                break
        if not error_detail:
            error_detail = result.stderr.strip()[:500]
        raise RuntimeError(
            f"AI inference exited with code {result.returncode}: {error_detail}"
        )

    # Parse JSON output from stdout
    stdout = result.stdout.strip()
    for line in reversed(stdout.splitlines()):
        line = line.strip()
        if line.startswith("{"):
            return json.loads(line)

    raise RuntimeError("AI inference returned no JSON output.")
