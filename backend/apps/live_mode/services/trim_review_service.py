"""
Trim Review service — orchestrates context extraction, analysis, and save.

Three operations:
  1. prepare_context()  — compute context window around an anchor point
  2. analyze_trim()     — extract subclip from recording, run AI, return result
  3. save_trim()        — persist analysis result as a LiveIncident

All offsets come in two coordinate systems:
  - "full-session" offsets: seconds from session recording start
  - "context-relative" offsets: seconds from context window start

The frontend operates in context-relative coordinates.
The backend maps to full-session offsets for ffmpeg extraction.
"""
import logging
import time
import uuid
from pathlib import Path

from django.conf import settings
from django.utils import timezone

from ..models import LiveSession, LiveIncident, LiveTriggerLog
from ..utils.constants import (
    PRE_TRIGGER_SECONDS,
    POST_TRIGGER_SECONDS,
    TRIM_MIN_SECONDS,
    TRIM_MAX_SECONDS,
    TRIM_CONTEXT_SECONDS,
    TRIM_DEFAULT_SECONDS,
)
from ..utils.media_paths import (
    trim_review_media_dir,
    incident_clip_upload_path,
)
from ..utils.ffmpeg_utils import extract_clip, validate_clip, probe_duration
from .incident_service import _run_ai_inference

logger = logging.getLogger(__name__)


def prepare_context(session, anchor_offset=None):
    """
    Compute the context window for trim review around an anchor point.

    anchor_offset: seconds from session start where the incident occurred.
                   If None, uses the end of available recording.

    Returns (context_info_dict, error_string).

    The returned dict includes:
      - context_start: full-session offset where context window starts
      - context_end: full-session offset where context window ends
      - context_duration_seconds: actual duration of context window
      - anchor_in_context: anchor position within context window
      - default_trim_start: suggested trim start (context-relative)
      - default_trim_end: suggested trim end (context-relative)
    """
    if session.status in (LiveSession.Status.RUNNING, LiveSession.Status.STREAM_READY):
        # Live mode: frontend provides its own recording blob.
        # We don't know exact recording duration yet — frontend will
        # determine actual duration from the blob's video metadata.
        # Return anchor-relative info so frontend can compute defaults.
        return {
            "source": "live",
            "anchor_offset": anchor_offset,
            "context_seconds": TRIM_CONTEXT_SECONDS,
            "message": "Session is live. Use frontend recording snapshot.",
        }, None

    # Post-live: need full recording
    if not session.full_recording_file:
        return None, "Session has no full recording available."

    rec_path = Path(settings.MEDIA_ROOT) / str(session.full_recording_file)
    if not rec_path.is_file():
        return None, "Full recording file not found on disk."

    recording_duration = session.full_recording_duration_seconds
    if not recording_duration:
        recording_duration = probe_duration(str(rec_path))

    if not recording_duration or recording_duration <= 0:
        return None, "Cannot determine recording duration."

    # Compute context window around the anchor
    if anchor_offset is None:
        anchor_offset = recording_duration

    anchor_offset = min(anchor_offset, recording_duration)

    # Context window: up to TRIM_CONTEXT_SECONDS before the anchor,
    # plus a small POST buffer (2s) after if available
    desired_start = max(0, anchor_offset - TRIM_CONTEXT_SECONDS)
    desired_end = min(recording_duration, anchor_offset + POST_TRIGGER_SECONDS)

    context_start = desired_start
    context_end = desired_end
    context_duration = context_end - context_start
    anchor_in_context = anchor_offset - context_start

    # Default trim: PRE_TRIGGER before anchor to POST_TRIGGER after anchor,
    # clamped to context bounds
    default_trim_end = min(anchor_in_context + POST_TRIGGER_SECONDS, context_duration)
    default_trim_start = max(0, default_trim_end - TRIM_DEFAULT_SECONDS)
    # Ensure minimum duration
    if default_trim_end - default_trim_start < TRIM_MIN_SECONDS:
        default_trim_end = min(default_trim_start + TRIM_MIN_SECONDS, context_duration)

    return {
        "source": "recording",
        "recording_duration": recording_duration,
        "context_start": round(context_start, 2),
        "context_end": round(context_end, 2),
        "context_duration_seconds": round(context_duration, 2),
        "anchor_offset": round(anchor_offset, 2),
        "anchor_in_context": round(anchor_in_context, 2),
        "default_trim_start": round(default_trim_start, 2),
        "default_trim_end": round(default_trim_end, 2),
    }, None


def analyze_trim(session, recording_path, trim_start, trim_end,
                 context_start=0):
    """
    Extract a subclip from the recording and run AI inference.

    Args:
        session: LiveSession instance
        recording_path: absolute path to recording file (snapshot or full recording)
        trim_start: start offset in context-relative seconds
        trim_end: end offset in context-relative seconds
        context_start: full-session offset where context window starts
                       (for mapping context-relative → full-session)

    Returns (result_dict, error_string).
    """
    duration = trim_end - trim_start

    # Validate trim bounds
    if duration < TRIM_MIN_SECONDS:
        return None, f"Trim duration {duration:.1f}s is below minimum {TRIM_MIN_SECONDS}s."
    if duration > TRIM_MAX_SECONDS:
        return None, f"Trim duration {duration:.1f}s exceeds maximum {TRIM_MAX_SECONDS}s."
    if trim_start < 0:
        return None, "Trim start cannot be negative."

    rec = Path(recording_path)
    if not rec.is_file():
        return None, "Recording file not found."

    # Map context-relative offsets to full-session offsets for ffmpeg
    absolute_start = context_start + trim_start
    absolute_end = context_start + trim_end

    t0 = time.monotonic()

    # Extract subclip to a temp location
    temp_dir = trim_review_media_dir(session.pk)
    temp_dir.mkdir(parents=True, exist_ok=True)
    temp_clip = temp_dir / f"trim_{uuid.uuid4().hex[:8]}.mp4"

    ok = extract_clip(str(rec), str(temp_clip), absolute_start, duration)
    if not ok:
        return None, "Failed to extract trim clip."

    clip_ok, actual_duration, validation_msg = validate_clip(str(temp_clip), duration)
    if not clip_ok:
        # Clean up failed clip
        temp_clip.unlink(missing_ok=True)
        return None, f"Trim clip validation failed: {validation_msg}"

    timings = {"extraction": round(time.monotonic() - t0, 3)}

    # Run AI inference
    ai_result = {}
    try:
        t1 = time.monotonic()
        ai_result = _run_ai_inference(str(temp_clip))
        timings["inference"] = round(time.monotonic() - t1, 3)
    except Exception as exc:
        logger.error("Trim review AI inference failed: %s", exc)
        ai_result = {"error": str(exc)}

    timings["total"] = round(time.monotonic() - t0, 3)

    return {
        "temp_clip_path": str(temp_clip),
        "actual_duration": actual_duration,
        "trim_start": trim_start,
        "trim_end": trim_end,
        "context_start": context_start,
        "absolute_start": absolute_start,
        "absolute_end": absolute_end,
        "ai_score": ai_result.get("probability"),
        "ai_label": ai_result.get("prediction", ""),
        "ai_metadata": {
            "logit": ai_result.get("logit"),
            "threshold": ai_result.get("threshold"),
            "num_views": ai_result.get("num_views"),
            "trim_timings": timings,
            "error": ai_result.get("error"),
        },
    }, None


def save_trim_as_incident(session, trim_start, trim_end, context_start,
                          temp_clip_path, ai_score, ai_label, ai_metadata,
                          trigger_reason=""):
    """
    Persist a trim review result as a LiveIncident with trigger_type='manual_trim'.

    trim_start / trim_end: context-relative offsets.
    context_start: full-session offset where context starts.
    Moves the temp clip to the permanent incident media path.
    Returns (incident, error_string).
    """
    duration = trim_end - trim_start
    absolute_start = context_start + trim_start
    absolute_end = context_start + trim_end

    # Create the incident
    now = timezone.now()

    incident = LiveIncident.objects.create(
        live_session=session,
        incident_timestamp=now,
        offset_seconds=absolute_end,  # incident "moment" = end of trim range
        pre_trigger_seconds=0,
        post_trigger_seconds=0,
        trigger_type="manual_trim",
        trigger_reason=trigger_reason,
        trim_start_offset=absolute_start,
        trim_end_offset=absolute_end,
        intended_clip_duration_seconds=duration,
        status=LiveIncident.Status.READY_FOR_REVIEW,
        ai_score=ai_score,
        ai_label=ai_label,
        ai_explanation_type="clip_level",
        ai_metadata=ai_metadata or {},
    )

    # Move temp clip to permanent location
    temp_path = Path(temp_clip_path)
    if temp_path.is_file():
        rel_path = incident_clip_upload_path(session.pk, incident.pk)
        perm_path = Path(settings.MEDIA_ROOT) / rel_path
        perm_path.parent.mkdir(parents=True, exist_ok=True)
        temp_path.rename(perm_path)
        incident.clip_file.name = rel_path
        incident.actual_clip_duration_seconds = probe_duration(str(perm_path))
        incident.progress_percent = 100
        incident.processing_stage = "ready_for_review"
        incident.save(update_fields=[
            "clip_file", "actual_clip_duration_seconds",
            "progress_percent", "processing_stage", "updated_at",
        ])

    LiveTriggerLog.objects.create(
        live_incident=incident,
        raw_trigger_data={
            "trim_start_context": trim_start,
            "trim_end_context": trim_end,
            "context_start": context_start,
            "absolute_start": absolute_start,
            "absolute_end": absolute_end,
            "duration": duration,
            "trigger_reason": trigger_reason,
            "source": "manual_trim",
        },
    )

    logger.info(
        "Saved trim review as incident %s for session %s (%.1f-%.1fs)",
        incident.pk, session.pk, trim_start, trim_end,
    )
    return incident, None


def cleanup_temp_trim_files(session_id):
    """Remove all temporary trim review clips for a session."""
    temp_dir = trim_review_media_dir(session_id)
    if temp_dir.is_dir():
        import shutil
        shutil.rmtree(str(temp_dir), ignore_errors=True)
        logger.info("Cleaned up trim review temp dir for session %s", session_id)
