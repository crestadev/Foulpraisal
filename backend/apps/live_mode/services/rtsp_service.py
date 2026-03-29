"""
RTSP service — server-side stream ingestion, recording, and health-checking.

Architecture overview:
  1. Frontend sends RTSP URL via session create.
  2. Backend validates & test-connects the stream (ffprobe).
  3. On session start, backend launches ffmpeg to ingest and record.
  4. During recording, a health-check loop monitors the ffmpeg process.
  5. Manual triggers extract clips from the live recording file.
  6. On session stop, ffmpeg is terminated and file finalized.

This module provides the building blocks. Actual ffmpeg process management
is designed to run within a background thread per session.
"""
import logging
import subprocess
import threading
import time
from pathlib import Path
from urllib.parse import urlparse

from django.conf import settings

from ..models import LiveSession
from ..utils.ffmpeg_utils import find_ffmpeg, find_ffprobe, probe_duration
from ..utils.media_paths import session_media_dir
from .source_service import update_source_status

logger = logging.getLogger(__name__)

# Active RTSP ingestion processes: {session_id: RTSPIngestionState}
_active_ingestions = {}
_lock = threading.Lock()


class RTSPIngestionState:
    """Tracks the state of an active RTSP ingestion process."""

    def __init__(self, session_id, rtsp_url, recording_path):
        self.session_id = session_id
        self.rtsp_url = rtsp_url
        self.recording_path = recording_path
        self.process = None          # subprocess.Popen
        self.thread = None           # health-check thread
        self.stop_event = threading.Event()
        self.started_at = None
        self.reconnect_count = 0
        self.max_reconnects = 3
        self.reconnect_delay = 5


# ── Connection testing ───────────────────────────────────────────────────

def test_rtsp_connection(rtsp_url, timeout=10):
    """
    Test an RTSP stream by probing with ffprobe.
    Returns (success: bool, info: dict, error: str | None).
    """
    ffprobe = find_ffprobe()
    if not ffprobe:
        return False, {}, "ffprobe not available on server."

    # Validate URL
    parsed = urlparse(rtsp_url)
    if parsed.scheme not in ("rtsp", "rtsps"):
        return False, {}, f"Invalid scheme: {parsed.scheme}"

    cmd = [
        ffprobe,
        "-v", "quiet",
        "-print_format", "json",
        "-show_streams",
        "-rtsp_transport", "tcp",
        "-analyzeduration", "5000000",  # 5 seconds analysis
        "-probesize", "5000000",
        str(rtsp_url),
    ]

    logger.info("Testing RTSP connection: %s", _mask_rtsp_url(rtsp_url))

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
        )

        if result.returncode != 0:
            error_msg = result.stderr.strip()[:200] if result.stderr else "Connection failed"
            return False, {}, f"RTSP probe failed: {error_msg}"

        import json
        data = json.loads(result.stdout)
        streams = data.get("streams", [])

        if not streams:
            return False, {}, "No streams found at RTSP URL."

        # Extract stream info
        video_streams = [s for s in streams if s.get("codec_type") == "video"]
        audio_streams = [s for s in streams if s.get("codec_type") == "audio"]

        info = {
            "video_streams": len(video_streams),
            "audio_streams": len(audio_streams),
        }

        if video_streams:
            vs = video_streams[0]
            info["video_codec"] = vs.get("codec_name", "unknown")
            info["width"] = vs.get("width")
            info["height"] = vs.get("height")
            fps_parts = vs.get("r_frame_rate", "0/1").split("/")
            if len(fps_parts) == 2 and int(fps_parts[1]) > 0:
                info["fps"] = round(int(fps_parts[0]) / int(fps_parts[1]), 1)

        logger.info("RTSP test OK: %s", info)
        return True, info, None

    except subprocess.TimeoutExpired:
        return False, {}, f"RTSP connection timed out ({timeout}s)."
    except Exception as exc:
        return False, {}, f"RTSP test error: {str(exc)}"


# ── Ingestion lifecycle ──────────────────────────────────────────────────

def start_rtsp_ingestion(session):
    """
    Start recording an RTSP stream to disk.
    Launches ffmpeg in a background thread and monitors health.
    Returns (success, error_msg).
    """
    config = session.source_config or {}
    rtsp_url = config.get("rtsp_url", "")
    if not rtsp_url:
        return False, "No RTSP URL in session config."

    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return False, "ffmpeg not available on server."

    # Prepare output path
    media_dir = session_media_dir(session.pk)
    media_dir.mkdir(parents=True, exist_ok=True)
    recording_path = str(media_dir / "full_recording.mp4")

    # Create ingestion state
    state = RTSPIngestionState(session.pk, rtsp_url, recording_path)
    state.max_reconnects = config.get("reconnect_attempts", 3)
    state.reconnect_delay = config.get("reconnect_delay_seconds", 5)

    # Start ffmpeg process
    ok, err = _launch_ffmpeg(state, ffmpeg)
    if not ok:
        return False, err

    # Register and start health monitor
    with _lock:
        _active_ingestions[session.pk] = state

    state.thread = threading.Thread(
        target=_health_monitor,
        args=(session.pk,),
        daemon=True,
    )
    state.thread.start()

    update_source_status(session, LiveSession.SourceStatus.ACTIVE, "RTSP stream connected.")
    logger.info("RTSP ingestion started for session %s", session.pk)
    return True, None


def stop_rtsp_ingestion(session):
    """
    Stop the RTSP recording for a session.
    Terminates ffmpeg and returns the recording path.
    """
    with _lock:
        state = _active_ingestions.pop(session.pk, None)

    if not state:
        logger.warning("No active RTSP ingestion for session %s", session.pk)
        return None

    # Signal health monitor to stop
    state.stop_event.set()

    # Terminate ffmpeg gracefully
    if state.process and state.process.poll() is None:
        try:
            state.process.terminate()
            state.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            state.process.kill()
            state.process.wait(timeout=5)
        except Exception as exc:
            logger.error("Error stopping ffmpeg for session %s: %s", session.pk, exc)

    update_source_status(session, LiveSession.SourceStatus.INACTIVE, "Recording stopped.")

    # Return recording path if file exists
    rec_path = Path(state.recording_path)
    if rec_path.is_file() and rec_path.stat().st_size > 0:
        return state.recording_path
    return None


def get_rtsp_status(session_id):
    """Get the current RTSP ingestion status for a session."""
    with _lock:
        state = _active_ingestions.get(session_id)

    if not state:
        return {"active": False}

    is_alive = state.process and state.process.poll() is None
    elapsed = time.monotonic() - state.started_at if state.started_at else 0

    return {
        "active": is_alive,
        "elapsed_seconds": round(elapsed, 1),
        "reconnect_count": state.reconnect_count,
        "recording_path": state.recording_path,
    }


# ── Internal helpers ─────────────────────────────────────────────────────

def _launch_ffmpeg(state, ffmpeg_path):
    """Launch the ffmpeg process for RTSP ingestion."""
    cmd = [
        ffmpeg_path, "-y",
        "-rtsp_transport", "tcp",
        "-i", state.rtsp_url,
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
        "-c:a", "aac",
        "-movflags", "+frag_keyframe+empty_moov+default_base_moof",
        "-f", "mp4",
        state.recording_path,
    ]

    logger.info("Launching RTSP ffmpeg: %s", _mask_rtsp_url(" ".join(cmd)))

    try:
        state.process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        state.started_at = time.monotonic()
        return True, None
    except Exception as exc:
        return False, f"Failed to launch ffmpeg: {exc}"


def _health_monitor(session_id):
    """
    Background thread that monitors the ffmpeg process.
    Handles reconnection if the stream drops.
    """
    while True:
        with _lock:
            state = _active_ingestions.get(session_id)
        if not state or state.stop_event.is_set():
            break

        # Check if process is still running
        if state.process and state.process.poll() is not None:
            exit_code = state.process.returncode
            logger.warning(
                "RTSP ffmpeg exited (code %d) for session %s",
                exit_code, session_id,
            )

            # Attempt reconnect
            if state.reconnect_count < state.max_reconnects:
                state.reconnect_count += 1
                logger.info(
                    "RTSP reconnect attempt %d/%d for session %s",
                    state.reconnect_count, state.max_reconnects, session_id,
                )

                try:
                    from ..models import LiveSession as LS
                    session = LS.objects.get(pk=session_id)
                    update_source_status(
                        session,
                        LiveSession.SourceStatus.RECONNECTING,
                        f"Reconnecting (attempt {state.reconnect_count}/{state.max_reconnects})...",
                    )
                except Exception:
                    pass

                time.sleep(state.reconnect_delay)

                ffmpeg = find_ffmpeg()
                if ffmpeg:
                    ok, _ = _launch_ffmpeg(state, ffmpeg)
                    if ok:
                        try:
                            session = LS.objects.get(pk=session_id)
                            update_source_status(
                                session,
                                LiveSession.SourceStatus.ACTIVE,
                                f"Reconnected (attempt {state.reconnect_count}).",
                            )
                        except Exception:
                            pass
                        continue

            # Max reconnects exceeded or reconnect failed
            logger.error("RTSP ingestion failed for session %s", session_id)
            with _lock:
                _active_ingestions.pop(session_id, None)

            try:
                from ..models import LiveSession as LS
                session = LS.objects.get(pk=session_id)
                update_source_status(
                    session,
                    LiveSession.SourceStatus.FAILED,
                    "Stream connection lost. Max reconnect attempts exceeded.",
                )
            except Exception:
                pass
            break

        # Sleep between health checks
        state.stop_event.wait(timeout=3)


def _mask_rtsp_url(text):
    """Mask credentials in RTSP URLs for logging."""
    import re
    return re.sub(r'(rtsp[s]?://)([^@]+)@', r'\1***@', text)
