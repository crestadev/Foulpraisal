"""
Media path helpers for live mode.
"""
from pathlib import Path
from django.conf import settings


def session_media_dir(session_id: int) -> Path:
    """Return absolute path: MEDIA_ROOT/live_sessions/<session_id>/"""
    return Path(settings.MEDIA_ROOT) / "live_sessions" / str(session_id)


def incident_media_dir(session_id: int, incident_id: int) -> Path:
    """Return absolute path for incident-level media."""
    return session_media_dir(session_id) / "incidents" / str(incident_id)


def full_recording_upload_path(session_id: int) -> str:
    """Relative path (from MEDIA_ROOT) for the full session recording."""
    return f"live_sessions/{session_id}/full_recording.webm"


def incident_clip_upload_path(session_id: int, incident_id: int) -> str:
    """Relative path for an incident clip (MP4)."""
    return f"live_sessions/{session_id}/incidents/{incident_id}.mp4"


def trim_review_media_dir(session_id: int) -> Path:
    """Return absolute path for trim review temp media."""
    return session_media_dir(session_id) / "trim_review"


def trim_context_upload_path(session_id: int, filename: str) -> str:
    """Relative path for a trim review context recording."""
    return f"live_sessions/{session_id}/trim_review/{filename}"


def trim_clip_path(session_id: int, incident_id: int) -> str:
    """Relative path for a trim review extracted clip (MP4)."""
    return f"live_sessions/{session_id}/incidents/{incident_id}_trim.mp4"


def preview_frame_path(session_id: int) -> str:
    """Relative path (from MEDIA_ROOT) for the live preview frame (JPEG)."""
    return f"live_sessions/{session_id}/preview_frame.jpg"


def preview_segment_path(session_id: int) -> str:
    """Relative path (from MEDIA_ROOT) for the live preview video segment (WebM)."""
    return f"live_sessions/{session_id}/preview_segment.webm"
