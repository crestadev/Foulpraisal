"""
FFmpeg utilities for live mode clip assembly and transcoding.

Resolution order for ffmpeg/ffprobe executables:
  1. Environment variable  FFMPEG_BINARY / FFPROBE_BINARY
  2. Django settings       settings.FFMPEG_BINARY / settings.FFPROBE_BINARY
  3. shutil.which() PATH lookup
"""
import logging
import os
import shutil
import subprocess

from django.conf import settings

logger = logging.getLogger(__name__)


# ─── Executable Resolution ──────────────────────────────────────


def _resolve_executable(name, env_var, settings_attr):
    """
    Resolve an executable path using:
      1. env var  (e.g. FFMPEG_BINARY)
      2. Django settings  (e.g. settings.FFMPEG_BINARY)
      3. shutil.which  (PATH lookup)
      4. Fresh system PATH lookup (Windows: re-reads Machine+User PATH
         from the registry so we find executables installed after the
         server process started)
    Returns absolute path string or None.
    """
    # 1. Env var
    path = os.environ.get(env_var)
    if path and os.path.isfile(path):
        return os.path.abspath(path)

    # 2. Django settings
    settings_val = getattr(settings, settings_attr, None)
    if settings_val:
        settings_val = str(settings_val)
        if os.path.isfile(settings_val):
            return os.path.abspath(settings_val)

    # 3. Current process PATH
    which_path = shutil.which(name)
    if which_path:
        return os.path.abspath(which_path)

    # 4. Windows: re-read system PATH from registry (catches installs
    #    that happened after this process started)
    if os.name == "nt":
        fresh_path = _get_fresh_system_path()
        if fresh_path:
            which_path = shutil.which(name, path=fresh_path)
            if which_path:
                return os.path.abspath(which_path)

    return None


def _get_fresh_system_path():
    """Read Machine + User PATH directly from the Windows registry."""
    try:
        import winreg
        machine_path = ""
        user_path = ""
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                            r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment") as key:
            machine_path, _ = winreg.QueryValueEx(key, "Path")
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Environment") as key:
            user_path, _ = winreg.QueryValueEx(key, "Path")
        return f"{machine_path};{user_path}"
    except Exception:
        return None


def find_ffmpeg():
    """Return resolved ffmpeg executable path, or None."""
    return _resolve_executable("ffmpeg", "FFMPEG_BINARY", "FFMPEG_BINARY")


def find_ffprobe():
    """Return resolved ffprobe executable path, or None."""
    return _resolve_executable("ffprobe", "FFPROBE_BINARY", "FFPROBE_BINARY")


def require_ffmpeg():
    """Return ffmpeg path or raise a clear configuration error."""
    path = find_ffmpeg()
    if not path:
        raise RuntimeError(
            "ffmpeg executable not found. "
            "Set the FFMPEG_BINARY environment variable, "
            "add FFMPEG_BINARY to Django settings, "
            "or add ffmpeg to your system PATH."
        )
    return path


# ─── Core Operations ────────────────────────────────────────────


def assemble_incident_clip(clip_paths, output_path,
                           pre_trigger_seconds=8, post_trigger_seconds=2):
    """
    Assemble an incident clip from 1-3 valid WebM files and transcode
    to H.264/MP4.

    The inputs are valid, standalone WebM blobs uploaded by the browser
    (each has its own EBML header and contiguous frames).  The function:

      1. Probes each input's duration.
      2. Calculates how much excess pre-trigger footage to skip.
      3. Concatenates inputs with the ffmpeg concat filter (re-encodes to
         H.264) and trims to the configured window.

    Raises RuntimeError on any failure.
    """
    ffmpeg = require_ffmpeg()

    if not clip_paths:
        raise RuntimeError("No input clips to assemble.")

    for p in clip_paths:
        if not os.path.isfile(p):
            raise RuntimeError(f"Input file missing: {p}")

    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    n = len(clip_paths)
    window = pre_trigger_seconds + post_trigger_seconds

    # ── probe each input ────────────────────────────────────────
    durations = [_probe_duration_ffprobe(p) for p in clip_paths]
    total_dur = sum(d for d in durations if d)
    seek = max(0, total_dur - window) if total_dur > window else 0

    logger.info(
        "[ffmpeg] assemble: %d input(s), durations=%s, total=%.1fs, "
        "seek=%.1fs, window=%.0fs → %s",
        n, durations, total_dur, seek, window, output_path,
    )

    # ── build ffmpeg command ────────────────────────────────────
    cmd = [ffmpeg, "-y"]
    for p in clip_paths:
        cmd.extend(["-i", p])

    if n == 1 and seek <= 0:
        # Simplest case: single input, no trimming
        cmd.extend([
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-movflags", "+faststart", "-an",
            output_path,
        ])
    elif n == 1:
        # Single input with trimming via filter
        fc = (
            f"[0:v]trim=start={seek:.3f},setpts=PTS-STARTPTS[out]"
        )
        cmd.extend([
            "-filter_complex", fc, "-map", "[out]",
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-movflags", "+faststart", "-an",
            output_path,
        ])
    else:
        # Multiple inputs: concat filter + optional trim
        concat_ins = "".join(f"[{i}:v]" for i in range(n))
        if seek > 0:
            fc = (
                f"{concat_ins}concat=n={n}:v=1:a=0[cv];"
                f"[cv]trim=start={seek:.3f},setpts=PTS-STARTPTS[out]"
            )
        else:
            fc = f"{concat_ins}concat=n={n}:v=1:a=0[out]"

        cmd.extend([
            "-filter_complex", fc, "-map", "[out]",
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-movflags", "+faststart", "-an",
            output_path,
        ])

    # ── run ─────────────────────────────────────────────────────
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        if proc.returncode != 0:
            detail = (proc.stderr or "")[:1000]
            logger.error("[ffmpeg] assemble failed (exit %d): %s",
                         proc.returncode, detail)
            raise RuntimeError(
                f"Clip assembly failed (exit {proc.returncode}): "
                f"{detail[:500]}"
            )
    except subprocess.TimeoutExpired:
        raise RuntimeError("Clip assembly timed out after 180 seconds.")
    except FileNotFoundError:
        raise RuntimeError(f"ffmpeg not found at resolved path: {ffmpeg}")

    if not os.path.isfile(output_path):
        raise RuntimeError("Clip assembly produced no output file.")

    return output_path


def transcode_to_h264(input_path, output_path=None):
    """
    Transcode a video to H.264/MP4 for browser playback.
    If output_path is None, replaces the input file in-place.
    Returns the path to the final file.
    If ffmpeg is unavailable, logs a warning and returns the input unchanged.
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        logger.warning("[ffmpeg] not found — skipping transcode, keeping original: %s", input_path)
        return input_path

    if not os.path.isfile(input_path):
        logger.warning("[ffmpeg] input file missing for transcode: %s", input_path)
        return input_path

    if output_path is None:
        output_path = input_path

    tmp_path = input_path + ".tmp.mp4"

    cmd = [
        ffmpeg, "-y",
        "-i", input_path,
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "23",
        "-movflags", "+faststart",
        "-an",
        tmp_path,
    ]

    logger.info("[ffmpeg] transcode: %s → %s", input_path, output_path)

    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        if proc.returncode == 0 and os.path.isfile(tmp_path):
            if output_path == input_path:
                os.replace(tmp_path, input_path)
            else:
                os.makedirs(os.path.dirname(output_path), exist_ok=True)
                os.replace(tmp_path, output_path)
            return output_path
        else:
            logger.warning("[ffmpeg] transcode failed (exit %d): %s",
                           proc.returncode, (proc.stderr or "")[:500])
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
            return input_path
    except subprocess.TimeoutExpired:
        logger.warning("[ffmpeg] transcode timed out after 120s")
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        return input_path
    except FileNotFoundError:
        logger.warning("[ffmpeg] executable disappeared during transcode: %s", ffmpeg)
        return input_path
    except Exception as e:
        logger.warning("[ffmpeg] transcode error: %s", e)
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        return input_path


def _probe_duration_ffprobe(file_path):
    """
    Probe file duration via ffprobe.  Returns float seconds or None.

    Tries format-level duration first, then falls back to reading
    packet timestamps (reliable for MediaRecorder WebM that often
    reports duration as N/A).
    """
    ffprobe = find_ffprobe()
    if not ffprobe or not os.path.isfile(file_path):
        return None

    # Attempt 1: format duration
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error",
             "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1",
             file_path],
            capture_output=True, text=True, timeout=15,
        )
        val = (proc.stdout or "").strip()
        if proc.returncode == 0 and val and val != "N/A":
            return round(float(val), 2)
    except Exception:
        pass

    # Attempt 2: last packet PTS (handles WebM with no Duration element)
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error",
             "-select_streams", "v:0",
             "-show_entries", "packet=pts_time",
             "-of", "csv=p=0",
             file_path],
            capture_output=True, text=True, timeout=30,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            lines = [l.strip() for l in proc.stdout.strip().split("\n")
                     if l.strip() and l.strip() != "N/A"]
            if lines:
                last_pts = float(lines[-1])
                return round(last_pts + 0.033, 2)   # +1 frame (~30fps)
    except Exception:
        pass

    return None