"""
Source service — validation, normalization, and capabilities for each source type.
"""
import logging
import re
from urllib.parse import urlparse

from ..models import LiveSession

logger = logging.getLogger(__name__)

# ── Source type capabilities ─────────────────────────────────────────────

SOURCE_CAPABILITIES = {
    LiveSession.SourceType.SCREEN: {
        "capture_side": "browser",       # Browser handles capture via getDisplayMedia
        "recording_side": "browser",     # Browser records to WebM
        "preview_side": "browser",       # Browser shows <video> from stream
        "supports_buffer": True,         # Rolling buffer for pre-trigger
        "supports_trim": True,           # Post-live trim review
        "supports_reconnect": False,     # No reconnect for screen share
        "requires_config": False,        # No extra config needed
    },
    LiveSession.SourceType.CAMERA: {
        "capture_side": "browser",
        "recording_side": "browser",
        "preview_side": "browser",
        "supports_buffer": True,
        "supports_trim": True,
        "supports_reconnect": False,
        "requires_config": False,        # Device ID optional (browser picker)
    },
    LiveSession.SourceType.VIRTUAL_CAMERA: {
        "capture_side": "browser",
        "recording_side": "browser",
        "preview_side": "browser",
        "supports_buffer": True,
        "supports_trim": True,
        "supports_reconnect": False,
        "requires_config": False,        # Virtual camera appears as regular device
    },
    LiveSession.SourceType.FILE_LIVE: {
        "capture_side": "browser",       # Browser plays a file and captures it
        "recording_side": "browser",
        "preview_side": "browser",
        "supports_buffer": True,
        "supports_trim": True,
        "supports_reconnect": False,
        "requires_config": False,        # File selected via browser file picker
    },
    LiveSession.SourceType.RTSP: {
        "capture_side": "server",        # Server-side FFmpeg ingestion
        "recording_side": "server",      # Server records directly
        "preview_side": "server",        # Server generates HLS/preview frames
        "supports_buffer": True,
        "supports_trim": True,
        "supports_reconnect": True,      # Auto-reconnect on stream drop
        "requires_config": True,         # Needs rtsp_url at minimum
    },
}


def get_source_capabilities(source_type):
    """Return capability dict for a source type."""
    return SOURCE_CAPABILITIES.get(source_type, SOURCE_CAPABILITIES[LiveSession.SourceType.SCREEN])


def get_all_source_types():
    """Return list of all source types with labels and capabilities."""
    return [
        {
            "value": st.value,
            "label": st.label,
            "capabilities": SOURCE_CAPABILITIES.get(st.value, {}),
        }
        for st in LiveSession.SourceType
    ]


# ── Source config validation ─────────────────────────────────────────────

def validate_source_config(source_type, source_config):
    """
    Validate source_config for a given source type.
    Returns (normalized_config, error_message).
    """
    if not isinstance(source_config, dict):
        source_config = {}

    validators = {
        LiveSession.SourceType.SCREEN: _validate_screen_config,
        LiveSession.SourceType.CAMERA: _validate_camera_config,
        LiveSession.SourceType.VIRTUAL_CAMERA: _validate_virtual_camera_config,
        LiveSession.SourceType.FILE_LIVE: _validate_file_live_config,
        LiveSession.SourceType.RTSP: _validate_rtsp_config,
    }

    validator = validators.get(source_type)
    if not validator:
        return source_config, f"Unknown source type: {source_type}"

    return validator(source_config)


def _validate_screen_config(config):
    """Screen share needs no special config."""
    return {
        "display_surface": config.get("display_surface", ""),  # monitor, window, browser
    }, None


def _validate_camera_config(config):
    """Camera may have a device_id."""
    return {
        "device_id": config.get("device_id", ""),
        "device_label": config.get("device_label", ""),
        "resolution": config.get("resolution", "1280x720"),
        "framerate": config.get("framerate", 30),
    }, None


def _validate_virtual_camera_config(config):
    """Virtual camera (OBS, vMix) — same as camera."""
    return {
        "device_id": config.get("device_id", ""),
        "device_label": config.get("device_label", ""),
        "resolution": config.get("resolution", "1280x720"),
        "framerate": config.get("framerate", 30),
        "software": config.get("software", ""),  # e.g. "obs", "vmix"
    }, None


def _validate_file_live_config(config):
    """File playback — no server-side config needed, file selected in browser."""
    return {
        "filename": config.get("filename", ""),
    }, None


def _validate_rtsp_config(config):
    """RTSP requires a valid URL."""
    rtsp_url = config.get("rtsp_url", "").strip()
    if not rtsp_url:
        return None, "RTSP URL is required."

    # Validate URL scheme
    parsed = urlparse(rtsp_url)
    if parsed.scheme not in ("rtsp", "rtsps"):
        return None, f"Invalid RTSP URL scheme: '{parsed.scheme}'. Must be rtsp:// or rtsps://."

    if not parsed.hostname:
        return None, "RTSP URL must include a hostname."

    # Sanitize — remove credentials from stored config if present
    sanitized_url = rtsp_url  # Store as-is for now (needed for connection)

    return {
        "rtsp_url": sanitized_url,
        "transport": config.get("transport", "tcp"),  # tcp or udp
        "reconnect_attempts": min(int(config.get("reconnect_attempts", 3)), 10),
        "reconnect_delay_seconds": min(int(config.get("reconnect_delay_seconds", 5)), 60),
        "recording_format": config.get("recording_format", "mp4"),  # mp4 or mkv
    }, None


# ── Source status management ─────────────────────────────────────────────

def update_source_status(session, status, message=""):
    """Update the source status on a session."""
    session.source_status = status
    session.source_status_message = message
    session.save(update_fields=["source_status", "source_status_message", "updated_at"])
    logger.info(
        "Session %s source_status → %s: %s",
        session.pk, status, message,
    )


def is_browser_source(source_type):
    """Return True if this source type is captured by the browser."""
    caps = get_source_capabilities(source_type)
    return caps.get("capture_side") == "browser"


def is_server_source(source_type):
    """Return True if this source type is captured by the server."""
    caps = get_source_capabilities(source_type)
    return caps.get("capture_side") == "server"
