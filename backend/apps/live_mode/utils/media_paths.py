"""
Media path helpers for live mode files.
"""
import os
from pathlib import Path
from django.conf import settings


def live_session_dir(session_id):
    """Return the media directory for a live session."""
    return os.path.join(str(settings.MEDIA_ROOT), "live_sessions", str(session_id))


def full_recording_path(session_id, ext="webm"):
    """Return the file path for the full session recording."""
    return os.path.join(live_session_dir(session_id), f"full_recording.{ext}")


def full_recording_relative(session_id, ext="webm"):
    """Return the MEDIA_ROOT-relative path for the full session recording."""
    return f"live_sessions/{session_id}/full_recording.{ext}"


def incident_dir(session_id, incident_id):
    """Return the media directory for an incident."""
    return os.path.join(live_session_dir(session_id), "incidents", str(incident_id))


def incident_clip_path(session_id, incident_id, ext="mp4"):
    """Return the file path for the assembled incident clip."""
    return os.path.join(incident_dir(session_id, incident_id), f"clip.{ext}")


def incident_clip_relative(session_id, incident_id, ext="mp4"):
    """Return the MEDIA_ROOT-relative path for the incident clip."""
    return f"live_sessions/{session_id}/incidents/{incident_id}/clip.{ext}"


def incident_segments_dir(session_id, incident_id):
    """Return the directory for uploaded raw segments."""
    return os.path.join(incident_dir(session_id, incident_id), "segments")


def trim_reviews_dir(session_id):
    """Return the directory for temporary trim review clips."""
    return os.path.join(live_session_dir(session_id), "trim_reviews")


def trim_clip_path(session_id, clip_name):
    """Return the file path for a trim review clip."""
    return os.path.join(trim_reviews_dir(session_id), clip_name)


def trim_clip_relative(session_id, clip_name):
    """Return the MEDIA_ROOT-relative path for a trim clip."""
    return f"live_sessions/{session_id}/trim_reviews/{clip_name}"


def ensure_dir(path):
    """Create directory and parents if they don't exist."""
    Path(path).mkdir(parents=True, exist_ok=True)
