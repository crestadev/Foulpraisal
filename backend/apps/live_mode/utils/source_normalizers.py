"""
Source normalization utilities — validate and normalize source_config
for each source type before session creation.
"""
from .constants import (
    SOURCE_SCREEN, SOURCE_CAMERA, SOURCE_VIRTUAL_CAMERA,
    SOURCE_FILE_LIVE, SOURCE_RTSP, BROWSER_SOURCES, SERVER_SOURCES,
)


def normalize_source_config(source_type, raw_config):
    """
    Validate and return a clean source_config dict for a given source_type.
    Raises ValueError on invalid config.
    """
    normalizer = _NORMALIZERS.get(source_type)
    if not normalizer:
        raise ValueError(f"Unknown source type: {source_type}")
    return normalizer(raw_config or {})


def get_preview_mode(source_type):
    """Return 'client' for browser sources, 'server' for server-managed sources."""
    if source_type in BROWSER_SOURCES:
        return "client"
    return "server"


def get_source_capabilities(source_type):
    """Return capability flags for a source type."""
    if source_type in BROWSER_SOURCES:
        return {
            "supports_client_buffer": True,
            "supports_backend_buffer": False,
            "supports_live_preview": True,
            "supports_trim_review": True,
            "supports_manual_trigger": True,
        }
    if source_type == SOURCE_RTSP:
        return {
            "supports_client_buffer": False,
            "supports_backend_buffer": True,
            "supports_live_preview": True,
            "supports_trim_review": True,
            "supports_manual_trigger": True,
        }
    return {}


# ─── Per-type normalizers ────────────────────────────────────────


def _normalize_screen(config):
    return {}


def _normalize_camera(config):
    return {
        "device_id": str(config.get("device_id", "")),
        "label": str(config.get("label", "")),
    }


def _normalize_virtual_camera(config):
    return {
        "device_id": str(config.get("device_id", "")),
        "label": str(config.get("label", "")),
    }


def _normalize_file_live(config):
    filename = str(config.get("filename", ""))
    if not filename:
        raise ValueError("filename is required for file_live source.")
    return {
        "filename": filename,
        "duration": config.get("duration"),
    }


def _normalize_rtsp(config):
    rtsp_url = str(config.get("rtsp_url", "")).strip()
    if not rtsp_url:
        raise ValueError("rtsp_url is required for RTSP source.")
    if not rtsp_url.startswith("rtsp://"):
        raise ValueError("rtsp_url must begin with rtsp://")
    return {
        "rtsp_url": rtsp_url,
        "transport": config.get("transport", "tcp"),
        "source_name": str(config.get("source_name", "")),
        "reconnect_policy": config.get("reconnect_policy", "auto"),
        "username": str(config.get("username", "")),
        "password": str(config.get("password", "")),
    }


_NORMALIZERS = {
    SOURCE_SCREEN: _normalize_screen,
    SOURCE_CAMERA: _normalize_camera,
    SOURCE_VIRTUAL_CAMERA: _normalize_virtual_camera,
    SOURCE_FILE_LIVE: _normalize_file_live,
    SOURCE_RTSP: _normalize_rtsp,
}
