"""Shared utilities for SoccerNet tracking scripts.

Centralises constants, TrackerArgs, and helper functions that were
previously duplicated across run_bytetrack_deepreid.py and
run_bytetrack_hsv.py.
"""

import subprocess
import sys
from pathlib import Path


# ── Shared path constants ─────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
OUTPUT_ROOT = AI_ROOT / "outputs" / "soccernet_results"
TRACKEVAL_ROOT = AI_ROOT / "TrackEval"
EVAL_SCRIPT = TRACKEVAL_ROOT / "eval_soccernet.py"


# ── Default BYTETracker arguments ─────────────────────────────────────
class TrackerArgs:
    """Arguments expected by BYTETracker.__init__()."""
    track_thresh = 0.05
    track_buffer = 180
    match_thresh = 1.0
    mot20 = False


# ── Sequence helpers ──────────────────────────────────────────────────
def read_seqinfo(seqinfo_path):
    """Parse seqinfo.ini for frame dimensions. Returns (width, height)."""
    width, height = 1920, 1080
    seqinfo_path = Path(seqinfo_path)
    if not seqinfo_path.is_file():
        return width, height
    for line in seqinfo_path.read_text(encoding="utf-8").splitlines():
        if line.startswith("imWidth="):
            width = int(line.split("=", 1)[1])
        elif line.startswith("imHeight="):
            height = int(line.split("=", 1)[1])
    return width, height


# ── Evaluation ────────────────────────────────────────────────────────
def evaluate_tracker(tracker_name: str):
    """Run TrackEval on a tracker output folder and return parsed metrics dict."""
    if not EVAL_SCRIPT.is_file():
        print(f"TrackEval script not found: {EVAL_SCRIPT}")
        return {}

    cmd = [sys.executable, str(EVAL_SCRIPT), "--tracker", tracker_name]
    try:
        result = subprocess.run(
            cmd,
            cwd=str(TRACKEVAL_ROOT),
            capture_output=True,
            text=True,
            timeout=600,
        )
        if result.returncode != 0:
            print(f"TrackEval failed for {tracker_name}: {result.returncode}")
            if result.stderr:
                print(result.stderr[:500])
    except subprocess.TimeoutExpired:
        print(f"TrackEval timeout for {tracker_name}")
    except Exception as exc:
        print(f"TrackEval exception for {tracker_name}: {exc}")

    summary_path = OUTPUT_ROOT / tracker_name / "pedestrian_summary.txt"
    if not summary_path.is_file():
        return {}
    lines = summary_path.read_text(encoding="utf-8").splitlines()
    if len(lines) < 2:
        return {}

    header = lines[0].strip().split()
    values = lines[1].strip().split()
    metrics = {}
    for key, value in zip(header, values):
        try:
            metrics[key] = float(value)
        except ValueError:
            metrics[key] = value
    return metrics


# ── Formatting ────────────────────────────────────────────────────────
def to_float_str(value, spec: str):
    """Format a value as a float string, returning 'N/A' on failure."""
    try:
        return format(float(value), spec)
    except (TypeError, ValueError):
        return "N/A"
