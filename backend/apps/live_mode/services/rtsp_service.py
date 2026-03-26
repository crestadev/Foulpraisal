"""
RTSP service — server-side RTSP stream ingestion, rolling buffer,
preview generation, and incident clip extraction.

Architecture:
  - RTSP is a server-managed source (not browser-captured)
  - The ingest worker connects via ffmpeg subprocess
  - Rolling buffer is written as short segments on disk
  - Incident clips are extracted from the rolling buffer
  - Full recording is assembled from segments on stop
  - Preview is delivered as periodic JPEG snapshots
"""
import json
import logging
import os
import shutil
import subprocess
import threading
import time
from pathlib import Path

from django.conf import settings

from apps.live_mode.models import LiveSession
from apps.live_mode.utils.constants import (
    SESSION_STATUS_RUNNING, SESSION_STATUS_STOPPED,
    SESSION_STATUS_FAILED, SESSION_STATUS_CONNECTING,
    SOURCE_STATUS_CONNECTING, SOURCE_STATUS_STREAMING,
    SOURCE_STATUS_DISCONNECTED, SOURCE_STATUS_FAILED,
    SOURCE_STATUS_RECONNECTING,
    RTSP_RECONNECT_ATTEMPTS, RTSP_RECONNECT_DELAY_SECONDS,
    RTSP_BUFFER_SEGMENT_SECONDS, RTSP_ROLLING_BUFFER_SEGMENTS,
    RTSP_PREVIEW_INTERVAL_SECONDS,
    PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS,
)
from apps.live_mode.utils.media_paths import (
    live_session_dir, ensure_dir, incident_clip_path, incident_clip_relative,
)
from apps.live_mode.utils.ffmpeg_utils import find_ffmpeg, find_ffprobe

logger = logging.getLogger(__name__)

# Active ingest workers keyed by session_id
_active_workers = {}
_worker_lock = threading.Lock()


class RTSPIngestWorker:
    """
    Background worker that connects to an RTSP stream via ffmpeg,
    writes rolling buffer segments, and captures preview snapshots.
    """

    def __init__(self, session_id, rtsp_url, transport="tcp"):
        self.session_id = session_id
        self.rtsp_url = rtsp_url
        self.transport = transport
        self._stop_event = threading.Event()
        self._thread = None
        self._process = None
        self._preview_thread = None

        # Directories
        self.buffer_dir = os.path.join(live_session_dir(session_id), "rtsp_buffer")
        self.preview_dir = os.path.join(live_session_dir(session_id), "preview")
        self.recording_dir = os.path.join(live_session_dir(session_id), "recording")

    def start(self):
        """Start the ingest worker in a background thread."""
        ensure_dir(self.buffer_dir)
        ensure_dir(self.preview_dir)
        ensure_dir(self.recording_dir)

        self._thread = threading.Thread(
            target=self._ingest_loop, daemon=True,
            name=f"rtsp-ingest-{self.session_id}",
        )
        self._thread.start()

        self._preview_thread = threading.Thread(
            target=self._preview_loop, daemon=True,
            name=f"rtsp-preview-{self.session_id}",
        )
        self._preview_thread.start()

        logger.info("[RTSP] Started ingest worker for session #%d", self.session_id)

    def stop(self):
        """Signal the worker to stop and wait for cleanup."""
        self._stop_event.set()
        if self._process:
            try:
                self._process.terminate()
                self._process.wait(timeout=10)
            except Exception:
                try:
                    self._process.kill()
                except Exception:
                    pass
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=15)
        logger.info("[RTSP] Stopped ingest worker for session #%d", self.session_id)

    @property
    def is_running(self):
        return self._thread is not None and self._thread.is_alive()

    def _update_source_status(self, status_val):
        """Update source_status on the session record."""
        try:
            LiveSession.objects.filter(pk=self.session_id).update(
                source_status=status_val
            )
        except Exception as e:
            logger.warning("[RTSP] Could not update source_status for #%d: %s",
                           self.session_id, e)

    def _ingest_loop(self):
        """Main ingest loop — connects to RTSP, writes rolling segments."""
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            logger.error("[RTSP] ffmpeg not found — cannot ingest RTSP for session #%d",
                         self.session_id)
            self._update_source_status(SOURCE_STATUS_FAILED)
            return

        attempt = 0
        while not self._stop_event.is_set() and attempt < RTSP_RECONNECT_ATTEMPTS:
            self._update_source_status(
                SOURCE_STATUS_CONNECTING if attempt == 0 else SOURCE_STATUS_RECONNECTING
            )

            try:
                # ffmpeg command to segment RTSP into rolling buffer files
                segment_pattern = os.path.join(self.buffer_dir, "seg_%05d.ts")
                cmd = [
                    ffmpeg,
                    "-rtsp_transport", self.transport,
                    "-i", self.rtsp_url,
                    "-c:v", "copy",
                    "-an",  # no audio for now
                    "-f", "segment",
                    "-segment_time", str(RTSP_BUFFER_SEGMENT_SECONDS),
                    "-segment_wrap", str(RTSP_ROLLING_BUFFER_SEGMENTS),
                    "-reset_timestamps", "1",
                    "-y",
                    segment_pattern,
                ]

                # Also write a continuous recording
                recording_path = os.path.join(self.recording_dir, "full.ts")
                cmd_full = [
                    ffmpeg,
                    "-rtsp_transport", self.transport,
                    "-i", self.rtsp_url,
                    "-c:v", "copy",
                    "-an",
                    "-y",
                    recording_path,
                ]

                # Use the segment command (rolling buffer + we'll assemble full later)
                self._process = subprocess.Popen(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                )

                # Wait a moment to see if ffmpeg starts successfully
                time.sleep(2)
                if self._process.poll() is not None:
                    stderr = self._process.stderr.read().decode(errors="replace")[:500]
                    raise RuntimeError(f"ffmpeg exited immediately: {stderr}")

                self._update_source_status(SOURCE_STATUS_STREAMING)
                attempt = 0  # Reset attempts on successful connection
                logger.info("[RTSP] Connected to stream for session #%d", self.session_id)

                # Monitor the process
                while not self._stop_event.is_set():
                    retcode = self._process.poll()
                    if retcode is not None:
                        # ffmpeg exited — stream dropped
                        logger.warning("[RTSP] ffmpeg exited (code=%d) for session #%d",
                                       retcode, self.session_id)
                        break
                    self._stop_event.wait(1)

            except Exception as e:
                logger.warning("[RTSP] Connection attempt %d failed for session #%d: %s",
                               attempt + 1, self.session_id, e)

            if not self._stop_event.is_set():
                attempt += 1
                if attempt < RTSP_RECONNECT_ATTEMPTS:
                    self._update_source_status(SOURCE_STATUS_RECONNECTING)
                    self._stop_event.wait(RTSP_RECONNECT_DELAY_SECONDS)

        if not self._stop_event.is_set():
            # Exhausted reconnect attempts
            logger.error("[RTSP] Exhausted reconnect attempts for session #%d", self.session_id)
            self._update_source_status(SOURCE_STATUS_FAILED)

    def _preview_loop(self):
        """Generate periodic JPEG preview snapshots from the buffer segments."""
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            return

        preview_path = os.path.join(self.preview_dir, "latest.jpg")

        while not self._stop_event.is_set():
            self._stop_event.wait(RTSP_PREVIEW_INTERVAL_SECONDS)
            if self._stop_event.is_set():
                break

            # Find the latest segment file
            try:
                segments = sorted(Path(self.buffer_dir).glob("seg_*.ts"))
                if not segments:
                    continue
                latest_seg = str(segments[-1])

                # Extract a frame from the latest segment
                subprocess.run(
                    [ffmpeg, "-y", "-i", latest_seg,
                     "-vframes", "1", "-q:v", "5",
                     preview_path],
                    capture_output=True, timeout=5,
                )
            except Exception as e:
                logger.debug("[RTSP] Preview capture failed for session #%d: %s",
                             self.session_id, e)

    def get_buffer_segments(self):
        """Return sorted list of current buffer segment paths."""
        return sorted(Path(self.buffer_dir).glob("seg_*.ts"))

    def extract_incident_clip(self, pre_seconds, post_seconds, output_path):
        """
        Extract an incident clip from the rolling buffer.
        Concatenates available recent segments and trims to the desired window.
        """
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            raise RuntimeError("ffmpeg not available for clip extraction")

        segments = self.get_buffer_segments()
        if not segments:
            raise RuntimeError("No buffer segments available for clip extraction")

        ensure_dir(os.path.dirname(output_path))

        # Create concat list
        concat_list = os.path.join(self.buffer_dir, "concat_list.txt")
        with open(concat_list, "w") as f:
            for seg in segments:
                f.write(f"file '{seg}'\n")

        # Concatenate segments and trim to desired duration
        total_window = pre_seconds + post_seconds
        try:
            result = subprocess.run(
                [ffmpeg, "-y",
                 "-f", "concat", "-safe", "0", "-i", concat_list,
                 "-t", str(total_window),
                 "-c:v", "libx264", "-preset", "fast",
                 "-movflags", "+faststart",
                 output_path],
                capture_output=True, text=True, timeout=60,
            )
            if result.returncode != 0:
                raise RuntimeError(f"ffmpeg clip extraction failed: {result.stderr[:500]}")
        finally:
            if os.path.exists(concat_list):
                os.remove(concat_list)

        return output_path


# ─── Public API ──────────────────────────────────────────────────


def start_rtsp_ingest(session):
    """Start RTSP ingestion for a session."""
    config = session.source_config or {}
    rtsp_url = config.get("rtsp_url", "")
    transport = config.get("transport", "tcp")

    if not rtsp_url:
        raise ValueError("No RTSP URL configured for this session.")

    worker = RTSPIngestWorker(session.pk, rtsp_url, transport)
    worker.start()

    with _worker_lock:
        _active_workers[session.pk] = worker

    return worker


def stop_rtsp_ingest(session):
    """Stop RTSP ingestion for a session."""
    with _worker_lock:
        worker = _active_workers.pop(session.pk, None)

    if worker:
        worker.stop()
        # Update source status
        LiveSession.objects.filter(pk=session.pk).update(
            source_status=SOURCE_STATUS_DISCONNECTED
        )
    return worker


def get_rtsp_worker(session_id):
    """Get the active RTSP worker for a session."""
    with _worker_lock:
        return _active_workers.get(session_id)


def validate_rtsp_connection(rtsp_url, transport="tcp", timeout=10):
    """
    Test an RTSP URL for connectivity before starting a session.
    Returns (success, error_message).
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return False, "ffmpeg is not available on this server."

    try:
        result = subprocess.run(
            [ffmpeg,
             "-rtsp_transport", transport,
             "-i", rtsp_url,
             "-t", "2",
             "-f", "null", "-"],
            capture_output=True, text=True,
            timeout=timeout,
        )
        # ffmpeg returns 0 or writes frames even if stream ends
        if "Connection refused" in result.stderr:
            return False, "Connection refused — check RTSP server."
        if "404 Not Found" in result.stderr:
            return False, "Stream not found (404) — check URL path."
        if "401 Unauthorized" in result.stderr:
            return False, "Authentication required — provide credentials."
        # If ffmpeg at least started reading, the URL is reachable
        if "Stream #0" in result.stderr or result.returncode == 0:
            return True, ""
        return False, f"Could not connect: {result.stderr[:200]}"
    except subprocess.TimeoutExpired:
        return False, f"Connection timed out after {timeout}s."
    except Exception as e:
        return False, str(e)


def extract_rtsp_incident_clip(session, incident, pre_seconds=None, post_seconds=None):
    """
    Extract an incident clip from the RTSP rolling buffer.
    Called when a manual trigger fires on an RTSP session.
    """
    pre_s = pre_seconds or PRE_TRIGGER_SECONDS
    post_s = post_seconds or POST_TRIGGER_SECONDS

    worker = get_rtsp_worker(session.pk)
    if not worker:
        raise RuntimeError("No active RTSP ingest worker for this session.")

    output = incident_clip_path(session.pk, incident.pk, ext="mp4")
    worker.extract_incident_clip(pre_s, post_s, output)

    return incident_clip_relative(session.pk, incident.pk, ext="mp4")


def get_rtsp_preview_url(session):
    """Return the URL for the latest RTSP preview snapshot."""
    preview_file = os.path.join(
        live_session_dir(session.pk), "preview", "latest.jpg"
    )
    if os.path.isfile(preview_file):
        return f"{settings.MEDIA_URL}live_sessions/{session.pk}/preview/latest.jpg"
    return None


def assemble_rtsp_full_recording(session):
    """
    Assemble full recording from RTSP recorded segments after session stop.
    Returns the relative path of the assembled file.
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return ""

    recording_dir = os.path.join(live_session_dir(session.pk), "rtsp_buffer")
    segments = sorted(Path(recording_dir).glob("seg_*.ts"))
    if not segments:
        return ""

    output = os.path.join(live_session_dir(session.pk), "full_recording.mp4")
    concat_list = os.path.join(recording_dir, "full_concat.txt")

    try:
        with open(concat_list, "w") as f:
            for seg in segments:
                f.write(f"file '{seg}'\n")

        result = subprocess.run(
            [ffmpeg, "-y",
             "-f", "concat", "-safe", "0", "-i", concat_list,
             "-c:v", "libx264", "-preset", "fast",
             "-movflags", "+faststart",
             output],
            capture_output=True, text=True, timeout=300,
        )
        if result.returncode != 0:
            logger.warning("[RTSP] Full recording assembly failed: %s",
                           result.stderr[:500])
            return ""
    finally:
        if os.path.exists(concat_list):
            os.remove(concat_list)

    return f"live_sessions/{session.pk}/full_recording.mp4"
