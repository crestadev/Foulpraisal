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
