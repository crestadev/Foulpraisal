"""
FFmpeg / FFprobe utilities for live mode clip assembly.

Resolution order for binaries:
1. Explicit env var  (FFMPEG_BINARY / FFPROBE_BINARY)
2. Django settings   (settings.FFMPEG_BINARY / settings.FFPROBE_BINARY)
3. shutil.which()    (PATH lookup)
"""
import json
import logging
import os
import shutil
import subprocess
from pathlib import Path

from django.conf import settings as django_settings

logger = logging.getLogger(__name__)


# ── Custom exception ─────────────────────────────────────────────────────

class FFmpegNotFoundError(RuntimeError):
    """Raised when ffmpeg or ffprobe executable cannot be located."""
    pass


# ── Binary resolution ────────────────────────────────────────────────────

def _find_binary(name: str) -> str | None:
    """
    Resolve ffmpeg or ffprobe binary path.

    Resolution order:
      1. Env var   FFMPEG_BINARY / FFPROBE_BINARY  (checked at call time)
      2. Django settings.FFMPEG_BINARY / settings.FFPROBE_BINARY
      3. shutil.which() PATH lookup
    """
    env_key = f"{name.upper()}_BINARY"

    # 1. Explicit env var
    env_val = os.environ.get(env_key, "")
    if env_val and Path(env_val).is_file():
        return env_val

    # 2. Django settings
    settings_val = getattr(django_settings, env_key, "")
    if settings_val and Path(str(settings_val)).is_file():
        return str(settings_val)

    # 3. PATH lookup
    found = shutil.which(name)
    return found


def find_ffmpeg() -> str | None:
    return _find_binary("ffmpeg")


def find_ffprobe() -> str | None:
    return _find_binary("ffprobe")


def require_ffmpeg() -> str:
    """Return absolute ffmpeg path or raise FFmpegNotFoundError."""
    path = find_ffmpeg()
    if not path:
        raise FFmpegNotFoundError(
            "ffmpeg executable not found. "
            "Set FFMPEG_BINARY env var or add ffmpeg to PATH."
        )
    return path


def require_ffprobe() -> str:
    """Return absolute ffprobe path or raise FFmpegNotFoundError."""
    path = find_ffprobe()
    if not path:
        raise FFmpegNotFoundError(
            "ffprobe executable not found. "
            "Set FFPROBE_BINARY env var or add ffprobe to PATH."
        )
    return path


# ── Probing ──────────────────────────────────────────────────────────────

def probe_duration(filepath: str) -> float | None:
    """Get duration of a media file in seconds, or None on failure."""
    ffprobe = find_ffprobe()
    if not ffprobe:
        logger.warning("ffprobe not found — cannot probe duration for %s", filepath)
        return None

    if not Path(filepath).is_file():
        logger.warning("probe_duration: input file missing: %s", filepath)
        return None

    cmd = [
        ffprobe,
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        str(filepath),
    ]
    logger.debug("probe_duration cmd: %s", " ".join(cmd))

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode == 0:
            data = json.loads(result.stdout)
            return float(data["format"]["duration"])
        logger.warning(
            "ffprobe non-zero exit (%d) for %s: %s",
            result.returncode, filepath, result.stderr[:300],
        )
    except subprocess.TimeoutExpired:
        logger.error("ffprobe timed out (30s) for %s", filepath)
    except Exception as exc:
        logger.warning("ffprobe duration failed for %s: %s", filepath, exc)
    return None


# ── Clip extraction ──────────────────────────────────────────────────────

def extract_clip(input_path: str, output_path: str,
                 start_seconds: float, duration_seconds: float) -> bool:
    """
    Extract a clip from a media file using ffmpeg.

    Uses -ss before -i for fast seeking, then -t for duration.
    Output is H.264 MP4 with -movflags +faststart for browser compatibility.

    Returns True on success, False on failure.
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        logger.error("ffmpeg not found — cannot extract clip from %s", input_path)
        return False

    if not Path(input_path).is_file():
        logger.error("extract_clip: input file missing: %s", input_path)
        return False

    Path(output_path).parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        ffmpeg, "-y",
        "-ss", str(start_seconds),
        "-i", str(input_path),
        "-t", str(duration_seconds),
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-c:a", "aac",
        "-movflags", "+faststart",
        str(output_path),
    ]
    logger.info(
        "extract_clip: %s -> %s (start=%.1fs, dur=%.1fs)",
        input_path, output_path, start_seconds, duration_seconds,
    )

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        if result.returncode != 0:
            logger.error(
                "extract_clip failed (exit %d): %s",
                result.returncode, result.stderr[:500],
            )
            return False
        logger.info("extract_clip: success -> %s", output_path)
        return True
    except subprocess.TimeoutExpired:
        logger.error("extract_clip timed out (300s) for %s", output_path)
        return False
    except Exception as exc:
        logger.error("extract_clip exception: %s", exc)
        return False


def validate_clip(filepath: str, expected_duration: float) -> tuple[bool, float | None, str]:
    """
    Strict clip validation: file size, ffprobe duration, video stream presence.

    Returns (ok, actual_duration, message).
    - ok=True: clip is valid, ready for AI inference.
    - ok=False: clip is corrupt/invalid, do NOT mark ready.
    """
    path = Path(filepath)
    _MIN_CLIP_BYTES = 1024

    # 1. File exists and has minimum size
    if not path.is_file():
        return False, None, f"Clip file does not exist: {filepath}"
    file_size = path.stat().st_size
    if file_size < _MIN_CLIP_BYTES:
        return False, None, f"Clip too small ({file_size} bytes, min {_MIN_CLIP_BYTES})"

    # 2. Probe duration
    actual_duration = probe_duration(filepath)
    if actual_duration is None:
        return False, None, "ffprobe could not determine clip duration (file may be corrupt)"

    # 3. Duration within tolerance
    lower = expected_duration * 0.3
    upper = expected_duration * 2.5
    if actual_duration < lower:
        return False, actual_duration, (
            f"Clip too short ({actual_duration:.1f}s vs {expected_duration:.0f}s expected, "
            f"min {lower:.1f}s)"
        )
    if actual_duration > upper:
        return False, actual_duration, (
            f"Clip too long ({actual_duration:.1f}s vs {expected_duration:.0f}s expected, "
            f"max {upper:.1f}s)"
        )

    # 4. Verify video stream exists via ffprobe
    ffprobe = find_ffprobe()
    if ffprobe:
        try:
            cmd = [
                ffprobe, "-v", "quiet",
                "-print_format", "json",
                "-show_streams",
                "-select_streams", "v",
                str(filepath),
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
            if result.returncode == 0:
                data = json.loads(result.stdout)
                streams = data.get("streams", [])
                if not streams:
                    return False, actual_duration, "No video stream found in clip"
            else:
                logger.warning("ffprobe stream check non-zero for %s", filepath)
        except Exception as exc:
            logger.warning("ffprobe stream check failed for %s: %s", filepath, exc)

    # Passed all checks
    msg = f"OK ({actual_duration:.1f}s, {file_size} bytes)"
    logger.info("validate_clip: %s — %s", filepath, msg)
    return True, actual_duration, msg
