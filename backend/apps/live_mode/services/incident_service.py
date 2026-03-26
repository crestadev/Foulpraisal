"""
Incident service — create, process, review, delete incidents.
"""
import json
import logging
import os
import shutil
import subprocess
import threading

from django.conf import settings
from django.utils import timezone

from apps.live_mode.models import LiveIncident, LiveTriggerLog, LiveSession
from apps.live_mode.utils.constants import (
    INCIDENT_CAPTURING, INCIDENT_UPLOADING, INCIDENT_ASSEMBLING,
    INCIDENT_TRANSCODING, INCIDENT_INFERENCE, INCIDENT_FINALIZING,
    INCIDENT_READY, INCIDENT_REVIEWED, INCIDENT_DISMISSED, INCIDENT_FAILED,
    DECISION_PENDING, DECISION_FOUL, DECISION_NO_FOUL, DECISION_DISMISSED,
    TRIGGER_MANUAL, PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS,
    SESSION_STATUS_RUNNING,
)
from apps.live_mode.utils.media_paths import (
    incident_dir, incident_clip_path, incident_clip_relative,
    incident_segments_dir, ensure_dir,
)
from apps.live_mode.utils.ffmpeg_utils import (
    transcode_to_h264, find_ffmpeg, find_ffprobe,
    assemble_incident_clip,
)

logger = logging.getLogger(__name__)


def create_manual_trigger(session, offset_seconds, trigger_reason="",
                          pre_trigger_seconds=None, post_trigger_seconds=None):
    """
    Create an incident record when the user manually triggers.
    """
    if session.status != SESSION_STATUS_RUNNING:
        raise ValueError("Cannot trigger incident — session is not running.")

    pre_s = pre_trigger_seconds if pre_trigger_seconds is not None else PRE_TRIGGER_SECONDS
    post_s = post_trigger_seconds if post_trigger_seconds is not None else POST_TRIGGER_SECONDS

    # Normalize blank/missing trigger_reason to a safe default
    reason = trigger_reason.strip() if trigger_reason else ""
    if not reason:
        reason = "manual_flag"

    incident = LiveIncident.objects.create(
        session=session,
        trigger_type=TRIGGER_MANUAL,
        trigger_reason=reason,
        incident_timestamp=timezone.now(),
        offset_seconds=offset_seconds,
        pre_trigger_seconds=pre_s,
        post_trigger_seconds=post_s,
        status=INCIDENT_CAPTURING,
    )

    # Create trigger log
    LiveTriggerLog.objects.create(
        incident=incident,
        raw_data={
            "offset_seconds": offset_seconds,
            "pre_trigger_seconds": pre_s,
            "post_trigger_seconds": post_s,
            "trigger_reason": reason,
        },
    )

    logger.info("[LiveIncident] Created manual trigger #%d for session #%d at offset %.1fs",
                incident.pk, session.pk, offset_seconds)
    return incident


def upload_incident_segments(incident, segment_files):
    """
    Save uploaded segment files and kick off clip assembly in background.
    """
    _update_progress(incident, INCIDENT_UPLOADING, 5)

    seg_dir = incident_segments_dir(incident.session_id, incident.pk)
    ensure_dir(seg_dir)

    saved_paths = []
    for i, seg_file in enumerate(segment_files):
        # Use a safe sequential filename
        ext = os.path.splitext(seg_file.name)[1] or ".webm"
        filename = f"segment_{i:04d}{ext}"
        filepath = os.path.join(seg_dir, filename)
        with open(filepath, "wb") as f:
            for chunk in seg_file.chunks():
                f.write(chunk)
        saved_paths.append(filepath)

    _update_progress(incident, INCIDENT_UPLOADING, 20)

    # Launch processing in background thread
    thread = threading.Thread(
        target=_process_incident,
        args=(incident.pk, saved_paths),
        daemon=True,
    )
    thread.start()
    return incident


def _process_incident(incident_id, segment_paths):
    """Background worker: assemble + validate clip → AI inference → finalize."""
    try:
        incident = LiveIncident.objects.get(pk=incident_id)
        ffmpeg_available = find_ffmpeg() is not None

        incident.refresh_from_db()
        pre_s = incident.pre_trigger_seconds or PRE_TRIGGER_SECONDS
        post_s = incident.post_trigger_seconds or POST_TRIGGER_SECONDS
        window = pre_s + post_s

        # ── Step 1: Assemble + transcode ────────────────────────
        _update_progress(incident, INCIDENT_ASSEMBLING, 25)
        mp4_output = incident_clip_path(incident.session_id, incident.pk, ext="mp4")
        ensure_dir(os.path.dirname(mp4_output))

        if not ffmpeg_available:
            raise RuntimeError(
                f"Cannot assemble {len(segment_paths)} clip(s) without "
                "ffmpeg. Install ffmpeg and re-trigger."
            )

        assemble_incident_clip(
            segment_paths, mp4_output,
            pre_trigger_seconds=pre_s,
            post_trigger_seconds=post_s,
        )
        final_clip = mp4_output
        final_relative = incident_clip_relative(
            incident.session_id, incident.pk, ext="mp4")

        _update_progress(incident, INCIDENT_TRANSCODING, 50)

        # ── Step 2: Validate output ─────────────────────────────
        actual_dur = _probe_duration(final_clip)
        if actual_dur is not None:
            if actual_dur < 1.0:
                raise RuntimeError(
                    f"Assembled clip too short ({actual_dur:.1f}s). "
                    "Recording buffer may have been empty."
                )
            if actual_dur > window * 3:
                raise RuntimeError(
                    f"Assembled clip too long ({actual_dur:.1f}s, "
                    f"expected ~{window}s). Assembly may be corrupt."
                )

        _update_progress(incident, INCIDENT_TRANSCODING, 60)

        # ── Step 3: AI inference ────────────────────────────────
        _update_progress(incident, INCIDENT_INFERENCE, 65)
        ai_result = _run_foul_inference(final_clip)
        _update_progress(incident, INCIDENT_INFERENCE, 90)

        # ── Step 4: Finalize ────────────────────────────────────
        _update_progress(incident, INCIDENT_FINALIZING, 95)

        incident.refresh_from_db()
        incident.clip_path = final_relative
        incident.clip_assembly_mode = "assembled"
        incident.actual_clip_duration_seconds = actual_dur
        incident.intended_clip_duration_seconds = window
        incident.ai_score = ai_result.get("probability")
        incident.ai_label = ai_result.get("prediction", "")
        incident.ai_anchor_seconds = pre_s
        incident.ai_explanation_type = "clip_level"
        incident.ai_metadata = {
            k: v for k, v in ai_result.items()
            if k not in ("prediction", "probability")
        }
        incident.status = INCIDENT_READY
        incident.processing_stage = ""
        incident.progress_percent = 100
        incident.processing_error = ""

        incident.save(update_fields=[
            "clip_path", "clip_assembly_mode",
            "intended_clip_duration_seconds", "actual_clip_duration_seconds",
            "ai_score", "ai_label",
            "ai_anchor_seconds", "ai_explanation_type", "ai_metadata",
            "status", "processing_stage", "progress_percent",
            "processing_error", "updated_at",
        ])

        # Clean up raw segments
        seg_dir = incident_segments_dir(incident.session_id, incident.pk)
        if os.path.isdir(seg_dir):
            shutil.rmtree(seg_dir, ignore_errors=True)

        logger.info(
            "[LiveIncident] #%d ready — duration=%.1fs, ai_score=%.4f, ai_label=%s",
            incident.pk, actual_dur or 0, incident.ai_score or 0, incident.ai_label,
        )

    except Exception as exc:
        logger.exception("[LiveIncident] Processing failed for #%d: %s", incident_id, exc)
        try:
            incident = LiveIncident.objects.get(pk=incident_id)
            incident.status = INCIDENT_FAILED
            incident.processing_error = f"Clip processing failed: {exc}"[:2000]
            incident.save(update_fields=["status", "processing_error", "updated_at"])
        except Exception:
            logger.exception("[LiveIncident] Could not update failed status for #%d", incident_id)


def _run_foul_inference(clip_path):
    """
    Run the foul detector on an incident clip via subprocess to AI venv.
    Returns dict with prediction, probability, etc.
    """
    python_exe = str(settings.AI_PYTHON_EXE)
    foul_dir = str(settings.AI_FOUL_DIR)

    # Use the live mode inference script that wraps predict_v7
    inference_script = os.path.join(str(settings.AI_DIR), "live_mode", "run_inference.py")

    if not os.path.isfile(inference_script):
        logger.warning("AI inference script not found at %s — returning empty result", inference_script)
        return {"prediction": "unknown", "probability": None}

    if not os.path.isfile(python_exe):
        logger.warning("AI Python exe not found at %s — returning empty result", python_exe)
        return {"prediction": "unknown", "probability": None}

    try:
        proc = subprocess.run(
            [python_exe, inference_script, "--clip", clip_path],
            capture_output=True, text=True, timeout=120,
            cwd=foul_dir,
        )
        if proc.returncode != 0:
            logger.warning("AI inference failed (exit %d): %s", proc.returncode, proc.stderr[:500])
            return {"prediction": "error", "probability": None, "error": proc.stderr[:500]}

        # Parse JSON output from stdout
        result = json.loads(proc.stdout.strip())
        return result
    except json.JSONDecodeError as e:
        logger.warning("AI inference returned invalid JSON: %s", e)
        return {"prediction": "error", "probability": None, "error": str(e)}
    except subprocess.TimeoutExpired:
        logger.warning("AI inference timed out")
        return {"prediction": "timeout", "probability": None, "error": "Inference timed out"}
    except Exception as e:
        logger.warning("AI inference error: %s", e)
        return {"prediction": "error", "probability": None, "error": str(e)}


def _probe_duration(file_path):
    """
    Get clip duration in seconds via ffprobe. Returns None if unavailable.
    """
    ffprobe = find_ffprobe()
    if not ffprobe or not os.path.isfile(file_path):
        return None
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", file_path],
            capture_output=True, text=True, timeout=15,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return round(float(proc.stdout.strip()), 2)
    except Exception as e:
        logger.debug("[ffprobe] duration probe failed for %s: %s", file_path, e)
    return None


def _update_progress(incident, stage, percent):
    """Update incident processing stage and progress."""
    incident.status = stage
    incident.processing_stage = stage
    incident.progress_percent = percent
    incident.save(update_fields=["status", "processing_stage", "progress_percent", "updated_at"])


def review_incident(incident, decision, review_note="", user=None, review_context=""):
    """Submit a review decision for an incident."""
    if incident.status not in (INCIDENT_READY, INCIDENT_REVIEWED, INCIDENT_DISMISSED):
        raise ValueError(f"Cannot review incident in '{incident.status}' state.")

    decision_map = {
        "foul": DECISION_FOUL,
        "no_foul": DECISION_NO_FOUL,
        "dismissed": DECISION_DISMISSED,
    }

    incident.final_decision = decision_map[decision]
    incident.review_note = review_note
    incident.reviewed_by = user
    incident.reviewed_at = timezone.now()
    incident.review_context = review_context or ""
    incident.status = INCIDENT_DISMISSED if decision == "dismissed" else INCIDENT_REVIEWED
    incident.save(update_fields=[
        "final_decision", "review_note", "reviewed_by", "reviewed_at",
        "review_context", "status", "updated_at",
    ])
    logger.info("[LiveIncident] Reviewed #%d — decision=%s context=%s", incident.pk, decision, review_context)
    return incident


def delete_incident(incident):
    """Permanently delete an incident and its media files."""
    incident_id = incident.pk
    session_id = incident.session_id
    delete_incident_media(incident)
    incident.delete()
    logger.info("[LiveIncident] Permanently deleted #%d from session #%d", incident_id, session_id)


def delete_incident_media(incident):
    """Delete all media files for an incident (clip, segments, temp files)."""
    inc_dir = incident_dir(incident.session_id, incident.pk)
    if os.path.isdir(inc_dir):
        shutil.rmtree(inc_dir, ignore_errors=True)
        logger.info("[LiveIncident] Deleted media dir: %s", inc_dir)

    # Also try to clean clip at the stored path
    if incident.clip_path:
        full_path = os.path.join(str(settings.MEDIA_ROOT), incident.clip_path)
        if os.path.isfile(full_path):
            os.remove(full_path)
