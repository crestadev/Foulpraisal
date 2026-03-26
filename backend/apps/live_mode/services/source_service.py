"""
Source service — unified source management for all source types.
Handles source lifecycle, validation, and capability queries.
"""
import logging

from apps.live_mode.models import LiveSession
from apps.live_mode.utils.constants import (
    SOURCE_RTSP, BROWSER_SOURCES, SERVER_SOURCES,
    SOURCE_STATUS_IDLE, SOURCE_STATUS_CONNECTING,
    SOURCE_STATUS_STREAMING, SOURCE_STATUS_DISCONNECTED,
    SOURCE_STATUS_FAILED,
)
from apps.live_mode.utils.source_normalizers import (
    normalize_source_config, get_preview_mode, get_source_capabilities,
)

logger = logging.getLogger(__name__)


def configure_source(session, source_type, source_config=None, source_label=""):
    """
    Validate and set source configuration on a session.
    Called during session creation or reconfiguration.
    """
    config = normalize_source_config(source_type, source_config)
    preview = get_preview_mode(source_type)

    session.source_type = source_type
    session.source_config = config
    session.source_label = source_label or _auto_label(source_type, config)
    session.preview_mode = preview
    session.source_status = SOURCE_STATUS_IDLE
    session.save(update_fields=[
        "source_type", "source_config", "source_label",
        "preview_mode", "source_status", "updated_at",
    ])
    logger.info(
        "[Source] Configured session #%d — type=%s label=%s preview=%s",
        session.pk, source_type, session.source_label, preview,
    )
    return session


def update_source_status(session, new_status):
    """Update the source health/connection status."""
    session.source_status = new_status
    session.save(update_fields=["source_status", "updated_at"])
    return session


def get_source_status_detail(session):
    """Return a dict describing the current source state for the UI."""
    caps = get_source_capabilities(session.source_type)
    return {
        "source_type": session.source_type,
        "source_label": session.source_label,
        "source_status": session.source_status,
        "preview_mode": session.preview_mode,
        "capabilities": caps,
        "source_config_summary": _safe_config_summary(session),
    }


def _auto_label(source_type, config):
    """Generate a default label from source type and config."""
    labels = {
        "screen": "Screen Share",
        "camera": config.get("label") or "Camera",
        "virtual_camera": config.get("label") or "Virtual Camera",
        "file_live": config.get("filename") or "Video File",
        "rtsp": config.get("source_name") or "RTSP Stream",
    }
    return labels.get(source_type, source_type)


def _safe_config_summary(session):
    """Return a sanitized config summary (no passwords)."""
    config = dict(session.source_config or {})
    config.pop("password", None)
    if "rtsp_url" in config:
        # Mask credentials in URL if embedded
        url = config["rtsp_url"]
        if "@" in url:
            parts = url.split("@", 1)
            config["rtsp_url"] = f"rtsp://***@{parts[1]}"
    return config
