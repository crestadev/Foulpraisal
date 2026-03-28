"""
Foul Review Integration Service
================================
Subprocess bridge between Django and the AI foul pipeline (ai/foul).

Follows the same pattern as ai_integration.py:
  - Constructs a subprocess command targeting the AI venv
  - Streams stdout for PROGRESS: lines
  - Reads the merged pipeline_results.json on completion

PROGRESS line format emitted by the AI pipeline:
    PROGRESS:stage:processed:total:message
    e.g. PROGRESS:extraction:5:40:Extracting clip 5/40
"""
import json
import logging
import re
import subprocess
import threading
from pathlib import Path
from typing import Callable, Optional

from django.conf import settings

logger = logging.getLogger(__name__)

PIPELINE_RESULTS_FILENAME = "pipeline_results.json"


def run_foul_pipeline(
    video_path: str,
    output_dir: str,
    window_s: float = 3.0,
    stride_s: float = 1.5,
    threshold: float = 0.5,
    progress_callback: Optional[Callable] = None,
) -> dict:
    """
    Run the foul candidate pipeline on a match video.

    progress_callback signature:
        callback(stage: str, processed: int, total: int, message: str)

    Returns a dict with keys: extraction_meta, merged_results, output_dir.
    Raises RuntimeError on failure.
    """
    python_exe = Path(settings.AI_PYTHON_EXE)
    foul_dir = Path(settings.AI_FOUL_DIR)

    for label, p in [
        ("AI Python interpreter", python_exe),
        ("AI foul directory", foul_dir),
    ]:
        if not p.exists():
            raise FileNotFoundError(f"{label} not found at: {p}")

    video = Path(video_path)
    if not video.exists():
        raise FileNotFoundError(f"Input video not found: {video}")

    cmd = [
        str(python_exe),
        "-m", str(settings.AI_FOUL_PIPELINE_MODULE),
        "full",
        "--video", str(video),
        "--output", str(output_dir),
        "--window", str(window_s),
        "--stride", str(stride_s),
        "--threshold", str(threshold),
    ]

    logger.info("--- Foul Pipeline Launch ---")
    logger.info("  Python : %s", python_exe)
    logger.info("  CWD    : %s", foul_dir)
    logger.info("  Video  : %s", video)
    logger.info("  Output : %s", output_dir)
    logger.info("  Command: %s", " ".join(cmd))

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        cwd=str(foul_dir),
    )

    # Drain stderr in a background thread to prevent pipe-buffer deadlock.
    # Without this, if the child writes enough to stderr (logging) to fill
    # the OS pipe buffer (~4 KB on Windows), it blocks — while the parent
    # is still waiting for more stdout.  Classic subprocess deadlock.
    stderr_chunks: list[str] = []

    def _drain_stderr():
        try:
            for err_line in proc.stderr:
                stderr_chunks.append(err_line)
        except ValueError:
            pass  # pipe closed

    stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
    stderr_thread.start()

    # Parse: PROGRESS:stage:processed:total:message
    progress_re = re.compile(r"^PROGRESS:([^:]+):(\d+):(\d+):(.*)$")
    stdout_lines = []

    try:
        for line in proc.stdout:
            line = line.rstrip("\n")
            stdout_lines.append(line)
            m = progress_re.match(line)
            if m and progress_callback:
                stage = m.group(1)
                processed = int(m.group(2))
                total = int(m.group(3))
                message = m.group(4)
                progress_callback(stage, processed, total, message)
    except RuntimeError:
        proc.kill()
        proc.wait()
        stderr_thread.join(timeout=5)
        raise

    stderr_thread.join(timeout=30)
    stderr_output = "".join(stderr_chunks)
    proc.wait()

    return_code = proc.returncode
    stdout_text = "\n".join(stdout_lines)

    logger.info("  Return code: %d", return_code)
    if stderr_output.strip():
        logger.warning("  STDERR:\n%s", stderr_output[:2000])

    if return_code != 0:
        detail = stderr_output.strip() or stdout_text.strip() or "(no output)"
        if len(detail) > 2000:
            detail = detail[-2000:]
        raise RuntimeError(
            f"Foul pipeline failed (exit code {return_code}).\n{detail}"
        )

    # Read results
    results_path = Path(output_dir) / PIPELINE_RESULTS_FILENAME
    if not results_path.exists():
        listing = "\n".join(f"  {p.name}" for p in Path(output_dir).iterdir()) or "  (empty)"
        raise RuntimeError(
            f"Foul pipeline did not produce {PIPELINE_RESULTS_FILENAME}.\n"
            f"Output directory contents:\n{listing}"
        )

    try:
        with open(results_path, "r") as f:
            merged_results = json.load(f)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Invalid JSON in pipeline results: {exc}") from exc

    # Also read extraction metadata if present
    extraction_meta = None
    meta_path = Path(output_dir) / "extraction_meta.json"
    if meta_path.exists():
        try:
            with open(meta_path, "r") as f:
                extraction_meta = json.load(f)
        except json.JSONDecodeError:
            pass

    return {
        "merged_results": merged_results,
        "extraction_meta": extraction_meta,
        "output_dir": str(output_dir),
    }
