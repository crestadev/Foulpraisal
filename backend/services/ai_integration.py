"""
AI Integration Service
======================
Clean boundary between the Django backend and the AI pipeline in ai/.

The AI pipeline lives in a *separate* venv (ai/venv) and is invoked as a
subprocess.  This module handles:

  - Constructing the subprocess command
  - Streaming stdout for PROGRESS: lines
  - Capturing stderr for error diagnostics
  - Collecting the JSON summary result
  - Re-encoding the annotated video to browser-safe H.264 MP4
  - Killing the subprocess on cancellation
"""
import json
import logging
import os
import subprocess
import tempfile
import re
from pathlib import Path
from typing import Callable, Optional

from django.conf import settings

logger = logging.getLogger(__name__)

# File names the AI script is contractually required to produce
SUMMARY_FILENAME = "summary.json"
# The AI pipeline writes XVID/AVI; keep .mp4 as a fallback for older runs.
OUTPUT_VIDEO_CANDIDATES = ["output_video.avi", "output_video.mp4"]
# Browser-safe re-encoded filename
BROWSER_VIDEO_FILENAME = "output_video_h264.mp4"
POSTER_FILENAME = "poster.jpg"


def run_ai_pipeline(
    video_path: str,
    progress_callback: Optional[Callable[[int, str], None]] = None,
    calibration_data: Optional[dict] = None,
) -> dict:
    """
    Run the full AI analysis pipeline on a video file.

    Parameters
    ----------
    calibration_data : dict, optional
        Pitch calibration payload (image_points, pitch_points, court_width,
        court_length) from the PitchCalibration model.

    Returns the parsed summary dict on success.
    Raises RuntimeError with a descriptive message on any failure.
    """
    # ── Resolve paths from settings ────────────────────────────────────
    python_exe = Path(settings.AI_PYTHON_EXE)
    bridge_script = Path(settings.AI_BRIDGE_SCRIPT)
    model_weights = Path(settings.AI_MODEL_WEIGHTS)
    cwd = Path(settings.AI_YOLO_DIR)

    # ── Pre-flight checks ──────────────────────────────────────────────
    for label, p in [
        ("AI Python interpreter", python_exe),
        ("AI bridge script", bridge_script),
        ("YOLO model weights", model_weights),
        ("AI working directory", cwd),
    ]:
        if not p.exists():
            raise FileNotFoundError(f"{label} not found at: {p}")

    video = Path(video_path)
    if not video.exists():
        raise FileNotFoundError(f"Input video not found: {video}")

    # ── Create isolated output directory ───────────────────────────────
    output_dir = Path(tempfile.mkdtemp(prefix="foulpraisal_"))
    summary_path = output_dir / SUMMARY_FILENAME

    # ── Build command ──────────────────────────────────────────────────
    cmd = [
        str(python_exe),
        str(bridge_script),
        "--input", str(video),
        "--output-dir", str(output_dir),
        "--model", str(model_weights),
    ]

    if calibration_data:
        cmd += ["--calibration-json", json.dumps(calibration_data)]

    logger.info("─── AI Pipeline Launch ───")
    logger.info("  Python   : %s", python_exe)
    logger.info("  Script   : %s", bridge_script)
    logger.info("  Input    : %s", video)
    logger.info("  Output   : %s", output_dir)
    logger.info("  Model    : %s", model_weights)
    logger.info("  CWD      : %s", cwd)
    logger.info("  Command  : %s", " ".join(cmd))

    # ── Launch subprocess ──────────────────────────────────────────────
    # stdout  → PROGRESS: lines (parsed) + misc prints
    # stderr  → separate pipe for error capture
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        cwd=str(cwd),
    )

    # ── Stream stdout, collect stderr ──────────────────────────────────
    progress_re = re.compile(r"^PROGRESS:(\d+):([^:]*):([^:]*):(.*)$")
    stdout_lines = []
    stderr_output = ""

    try:
        for line in proc.stdout:
            line = line.rstrip("\n")
            stdout_lines.append(line)
            m = progress_re.match(line)
            if m and progress_callback:
                pct = int(m.group(1))
                message = m.group(4) or m.group(2)
                progress_callback(pct, message)
    except RuntimeError:
        # progress_callback raised (cancellation) — kill immediately
        proc.kill()
        proc.wait()
        raise

    stderr_output = proc.stderr.read()
    proc.wait()

    return_code = proc.returncode
    stdout_text = "\n".join(stdout_lines)

    logger.info("  Return code : %d", return_code)
    if stderr_output.strip():
        logger.warning("  STDERR:\n%s", stderr_output[:2000])

    # ── Handle non-zero exit ───────────────────────────────────────────
    if return_code != 0:
        # Build a useful error message from whatever output we have
        detail = stderr_output.strip() or stdout_text.strip() or "(no output)"
        # Truncate to a reasonable length for DB storage
        if len(detail) > 2000:
            detail = detail[-2000:]
        raise RuntimeError(
            f"AI pipeline failed (exit code {return_code}).\n{detail}"
        )

    # ── Validate expected outputs ──────────────────────────────────────
    if not summary_path.exists():
        listing = "\n".join(f"  {p.name}" for p in output_dir.iterdir()) or "  (empty)"
        raise RuntimeError(
            f"AI script exited successfully but did not produce {SUMMARY_FILENAME}.\n"
            f"Output directory contents:\n{listing}\n"
            f"Last stdout: {stdout_text[-500:] if stdout_text else '(none)'}"
        )

    # ── Read and return the summary ────────────────────────────────────
    try:
        with open(summary_path, "r") as f:
            result = json.load(f)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            f"AI pipeline produced invalid JSON in {SUMMARY_FILENAME}: {exc}"
        ) from exc

    # Find the annotated video (pipeline may produce .avi or .mp4)
    video_out_path = None
    for candidate in OUTPUT_VIDEO_CANDIDATES:
        p = output_dir / candidate
        if p.exists() and p.stat().st_size > 0:
            video_out_path = p
            break

    if video_out_path:
        raw_size = video_out_path.stat().st_size
        logger.info("  Raw annotated video: %s (%d bytes)", video_out_path, raw_size)

        # Re-encode to browser-safe H.264 MP4
        browser_path = output_dir / BROWSER_VIDEO_FILENAME
        try:
            _reencode_to_h264(video_out_path, browser_path)
            result["_output_video_path"] = str(browser_path)
            logger.info("  Browser-safe video: %s (%d bytes)",
                        browser_path, browser_path.stat().st_size)
        except Exception as e:
            logger.warning("  ffmpeg re-encode failed, falling back to raw: %s", e)
            result["_output_video_path"] = str(video_out_path)

        # Generate poster thumbnail from the browser-safe video (or raw)
        final_video = browser_path if browser_path.exists() else video_out_path
        poster_path = output_dir / POSTER_FILENAME
        try:
            _generate_poster(final_video, poster_path)
            result["_output_poster_path"] = str(poster_path)
            logger.info("  Poster thumbnail: %s (%d bytes)",
                        poster_path, poster_path.stat().st_size)
        except Exception as e:
            logger.warning("  Poster generation failed: %s", e)

    logger.info("─── AI Pipeline Complete ───")
    result["_output_dir"] = str(output_dir)
    return result


def _get_ffmpeg_exe() -> str:
    """Resolve the ffmpeg binary path — try imageio-ffmpeg first, then system PATH."""
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        pass
    import shutil
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    raise FileNotFoundError(
        "ffmpeg not found. Install imageio-ffmpeg (pip install imageio-ffmpeg) "
        "or ensure ffmpeg is on the system PATH."
    )


def _reencode_to_h264(source: Path, dest: Path) -> None:
    """
    Re-encode a video file to browser-compatible H.264 MP4.

    Uses the ffmpeg binary bundled with imageio-ffmpeg (preferred)
    or falls back to a system ffmpeg on PATH.
    """
    ffmpeg_exe = _get_ffmpeg_exe()

    cmd = [
        ffmpeg_exe,
        "-y",                       # overwrite without asking
        "-i", str(source),          # input
        "-c:v", "libx264",          # H.264 video codec
        "-preset", "fast",          # encoding speed / quality trade-off
        "-crf", "23",               # constant rate factor (quality)
        "-pix_fmt", "yuv420p",      # required for browser compatibility
        "-movflags", "+faststart",  # put moov atom at front for streaming
        "-an",                      # no audio (annotated video has none)
        str(dest),
    ]
    logger.info("  Re-encoding: %s", " ".join(cmd))

    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=600,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError("ffmpeg video re-encoding timed out after 600 s")

    if proc.returncode != 0:
        stderr_tail = proc.stderr.decode(errors="replace")[-1000:]
        raise RuntimeError(
            f"ffmpeg exited with code {proc.returncode}:\n{stderr_tail}"
        )

    if not dest.exists() or dest.stat().st_size == 0:
        raise RuntimeError("ffmpeg produced an empty or missing output file.")


def _generate_poster(source: Path, dest: Path, seek_sec: float = 1.0) -> None:
    """
    Extract a single frame from the video as a JPEG poster thumbnail.
    Seeks a short way in to avoid potential black leader frames.
    """
    ffmpeg_exe = _get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-y",
        "-ss", str(seek_sec),
        "-i", str(source),
        "-vframes", "1",
        "-q:v", "2",
        str(dest),
    ]
    logger.info("  Generating poster: %s", " ".join(cmd))
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    if proc.returncode != 0 or not dest.exists() or dest.stat().st_size == 0:
        # Retry at frame 0 if seek failed (video shorter than seek_sec)
        cmd[3] = "0"
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    if not dest.exists() or dest.stat().st_size == 0:
        raise RuntimeError("Poster generation produced no output.")
