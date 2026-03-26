"""
Trim Review service — extract clip, run AI analysis, save as incident.

This service keeps trim extraction, AI invocation, and incident creation
cleanly separated.  The AI runs as a subprocess (same boundary used by
incident_service._run_foul_inference).
"""
import logging
import os
import shutil
import subprocess
import uuid

from django.conf import settings
from django.utils import timezone

from apps.live_mode.models import LiveIncident, LiveSession
from apps.live_mode.utils.constants import (
    TRIM_CONTEXT_SECONDS, TRIM_MIN_DURATION, TRIM_MAX_DURATION,
    TRIGGER_MANUAL_TRIM, INCIDENT_READY, INCIDENT_FAILED,
    DECISION_PENDING, SESSION_STATUS_RUNNING, SESSION_STATUS_STOPPED,
)
from apps.live_mode.utils.media_paths import (
    full_recording_path, trim_reviews_dir, trim_clip_path,
    trim_clip_relative, incident_clip_path, incident_clip_relative,
    incident_dir, ensure_dir,
)
from apps.live_mode.utils.ffmpeg_utils import (
    require_ffmpeg, find_ffprobe, _probe_duration_ffprobe,
)
from apps.live_mode.services.incident_service import _run_foul_inference

logger = logging.getLogger(__name__)


# ─── Helpers ─────────────────────────────────────────────────────


def _resolve_source_path(session):
    """Return absolute path to the session's source video, or None."""
    if not session.full_match_file:
        return None
    path = os.path.join(str(settings.MEDIA_ROOT), session.full_match_file)
    return path if os.path.isfile(path) else None


def _source_duration(session):
    """Return source video duration in seconds."""
    if session.full_match_duration_seconds:
        return session.full_match_duration_seconds
    src = _resolve_source_path(session)
    if src:
        return _probe_duration_ffprobe(src)
    return None


# ─── Public API ──────────────────────────────────────────────────


def get_trim_context(session):
    """
    Return metadata about the available trim context for a session.

    During a running session the context window is the most recent
    TRIM_CONTEXT_SECONDS.  For a stopped session it is the full
    recording (up to TRIM_CONTEXT_SECONDS from the end by default,
    but the user can scrub anywhere).
    """
    source_path = _resolve_source_path(session)
    duration = _source_duration(session)

    is_live = session.status == SESSION_STATUS_RUNNING
    # During live sessions, the video source exists in the frontend's
    # MediaRecorder buffer — the backend has no file yet but trim is
    # still available because the frontend uploads a snapshot.
    has_source = source_path is not None or is_live

    if duration and duration > 0:
        context_end = duration
        context_start = max(0, duration - TRIM_CONTEXT_SECONDS)
        context_duration = context_end - context_start
    else:
        context_end = TRIM_CONTEXT_SECONDS
        context_start = 0
        context_duration = TRIM_CONTEXT_SECONDS

    return {
        "session_id": session.pk,
        "session_status": session.status,
        "has_source_video": has_source,
        "source_mode": "live_buffer" if (is_live and not source_path) else "server_file",
        "source_duration_seconds": duration,
        "context_start_offset": round(context_start, 2),
        "context_end_offset": round(context_end, 2),
        "context_duration": round(context_duration, 2),
        "trim_min_duration": TRIM_MIN_DURATION,
        "trim_max_duration": TRIM_MAX_DURATION,
        "default_trim_duration": 10,
    }


def analyze_trim(session, start_offset, end_offset, uploaded_source=None):
    """
    Extract the selected subclip and run foul AI on it.

    Returns a dict with clip info + AI result.  The trimmed clip is
    stored as a temporary file under trim_reviews/.  It is NOT
    persisted as an incident until the user explicitly saves.

    If *uploaded_source* is provided (e.g. a live buffer snapshot
    sent from the frontend), it is saved to disk and used as the
    extraction source instead of the session's stored recording.
    """
    # ── validate ────────────────────────────────────────────────
    _validate_trim_range(session, start_offset, end_offset)

    # Resolve source: uploaded file (live) or server file (post-live)
    if uploaded_source:
        source = _save_uploaded_source(session, uploaded_source)
    else:
        source = _resolve_source_path(session)

    if not source:
        raise ValueError(
            "No source video available for this session. "
            "Upload or record a full session first."
        )

    duration = round(end_offset - start_offset, 2)
    clip_name = f"trim_{uuid.uuid4().hex[:12]}.mp4"

    # ── extract subclip ─────────────────────────────────────────
    out_dir = trim_reviews_dir(session.pk)
    ensure_dir(out_dir)
    out_path = trim_clip_path(session.pk, clip_name)

    _extract_subclip(source, out_path, start_offset, end_offset)

    # ── probe actual duration ───────────────────────────────────
    actual_dur = _probe_duration_ffprobe(out_path)

    # ── AI inference ────────────────────────────────────────────
    ai_result = _run_foul_inference(out_path)

    logger.info(
        "[TrimReview] session=%d range=%.1f–%.1fs ai=%s (%.4f)",
        session.pk, start_offset, end_offset,
        ai_result.get("prediction"), ai_result.get("probability") or 0,
    )

    return {
        "session_id": session.pk,
        "start_offset_seconds": start_offset,
        "end_offset_seconds": end_offset,
        "duration_seconds": duration,
        "actual_clip_duration_seconds": actual_dur,
        "clip_name": clip_name,
        "clip_relative_path": trim_clip_relative(session.pk, clip_name),
        "ai_score": ai_result.get("probability"),
        "ai_label": ai_result.get("prediction", ""),
        "ai_metadata": {
            k: v for k, v in ai_result.items()
            if k not in ("prediction", "probability")
        },
    }


def save_trim_as_incident(session, analysis_result, user=None):
    """
    Persist a trim analysis result as a LiveIncident.

    Moves the temporary trim clip into the incident's permanent
    media directory and creates the database record.
    """
    start = analysis_result["start_offset_seconds"]
    end = analysis_result["end_offset_seconds"]
    duration = analysis_result["duration_seconds"]
    clip_name = analysis_result["clip_name"]

    # Create incident record
    incident = LiveIncident.objects.create(
        session=session,
        trigger_type=TRIGGER_MANUAL_TRIM,
        trigger_reason="manual_trim",
        incident_timestamp=timezone.now(),
        offset_seconds=start,
        pre_trigger_seconds=0,
        post_trigger_seconds=0,
        trim_start_offset_seconds=start,
        trim_end_offset_seconds=end,
        actual_clip_duration_seconds=analysis_result.get("actual_clip_duration_seconds"),
        intended_clip_duration_seconds=duration,
        clip_assembly_mode="trim_extract",
        ai_score=analysis_result.get("ai_score"),
        ai_label=analysis_result.get("ai_label", ""),
        ai_anchor_seconds=0,
        ai_explanation_type="clip_level",
        ai_metadata=analysis_result.get("ai_metadata", {}),
        status=INCIDENT_READY,
        final_decision=DECISION_PENDING,
        progress_percent=100,
    )

    # Move clip from trim_reviews/ → incidents/{id}/
    src_clip = trim_clip_path(session.pk, clip_name)
    dst_clip = incident_clip_path(session.pk, incident.pk, ext="mp4")
    ensure_dir(os.path.dirname(dst_clip))

    if os.path.isfile(src_clip):
        shutil.move(src_clip, dst_clip)
        incident.clip_path = incident_clip_relative(
            session.pk, incident.pk, ext="mp4"
        )
        incident.save(update_fields=["clip_path", "updated_at"])

    logger.info(
        "[TrimReview] Saved incident #%d for session #%d (%.1f–%.1fs)",
        incident.pk, session.pk, start, end,
    )
    return incident


def cleanup_temp_clips(session_id):
    """Remove all temporary trim clips for a session."""
    d = trim_reviews_dir(session_id)
    if os.path.isdir(d):
        shutil.rmtree(d, ignore_errors=True)


# ─── Internal ────────────────────────────────────────────────────


def _save_uploaded_source(session, uploaded_file):
    """
    Save an uploaded video file (e.g. live buffer snapshot) to disk
    so ffmpeg can read it.  Returns the absolute path.
    """
    dest_dir = trim_reviews_dir(session.pk)
    ensure_dir(dest_dir)
    dest = os.path.join(dest_dir, "uploaded_source.webm")
    with open(dest, "wb") as f:
        for chunk in uploaded_file.chunks():
            f.write(chunk)
    logger.info("[TrimReview] Saved uploaded source (%d bytes) → %s",
                uploaded_file.size, dest)
    return dest


def _validate_trim_range(session, start_offset, end_offset):
    """Raise ValueError if the trim range is invalid."""
    if start_offset < 0:
        raise ValueError("start_offset must be >= 0.")
    if end_offset <= start_offset:
        raise ValueError("end_offset must be greater than start_offset.")

    duration = end_offset - start_offset
    if duration < TRIM_MIN_DURATION:
        raise ValueError(
            f"Selected clip is too short ({duration:.1f}s). "
            f"Minimum is {TRIM_MIN_DURATION}s."
        )
    if duration > TRIM_MAX_DURATION:
        raise ValueError(
            f"Selected clip is too long ({duration:.1f}s). "
            f"Maximum is {TRIM_MAX_DURATION}s."
        )

    source_dur = _source_duration(session)
    if source_dur and end_offset > source_dur + 1:
        raise ValueError(
            f"end_offset ({end_offset:.1f}s) exceeds source duration "
            f"({source_dur:.1f}s)."
        )


def _extract_subclip(source_path, output_path, start_seconds, end_seconds):
    """
    Extract a subclip from source using ffmpeg.
    Uses -ss before -i for fast seeking + -t for duration.
    Re-encodes to H.264/MP4 for browser compatibility.
    """
    ffmpeg = require_ffmpeg()
    duration = end_seconds - start_seconds

    cmd = [
        ffmpeg, "-y",
        "-ss", f"{start_seconds:.3f}",
        "-i", source_path,
        "-t", f"{duration:.3f}",
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-movflags", "+faststart",
        "-an",
        output_path,
    ]

    logger.info(
        "[ffmpeg] trim extract: %s → %s (ss=%.1f t=%.1f)",
        source_path, output_path, start_seconds, duration,
    )

    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=120,
        )
        if proc.returncode != 0:
            detail = (proc.stderr or "")[:500]
            raise RuntimeError(
                f"Trim extraction failed (exit {proc.returncode}): {detail}"
            )
    except subprocess.TimeoutExpired:
        raise RuntimeError("Trim extraction timed out after 120 seconds.")

    if not os.path.isfile(output_path):
        raise RuntimeError("Trim extraction produced no output file.")
