"""Shared MOT file I/O utilities.

Used by run_bytetrack_deepreid.py, run_bytetrack_hsv.py, and
postprocess_tracks.py to avoid duplicated load/save logic.
"""

import numpy as np
from pathlib import Path


def load_mot_detections(det_path):
    """Load MOT-format detections file into (N, 10) float32 array, sorted by frame."""
    det_path = Path(det_path)
    rows = []
    with open(det_path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split(",")
            if len(parts) < 7:
                continue
            try:
                rows.append([float(x) for x in parts[:10]])
            except ValueError:
                continue
    if not rows:
        return np.zeros((0, 10), dtype=np.float32)
    det = np.array(rows, dtype=np.float32)
    return det[np.argsort(det[:, 0])]


def save_mot_rows(path, rows):
    """Save list of row lists/arrays to MOT-format text file."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    arr = np.array(rows, dtype=np.float32) if rows else np.zeros((0, 10), dtype=np.float32)
    np.savetxt(
        path,
        arr,
        fmt="%.0f,%.0f,%.6f,%.6f,%.6f,%.6f,%.6f,%.0f,%.0f,%.0f",
    )
