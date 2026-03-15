"""
Pitch calibration registry for the YOLO26 football pipeline.

Each calibration maps a video identifier (usually the filename stem, e.g.
"100") to four pixel keypoints that correspond to real-world pitch
landmarks.

HOW TO ADD A NEW CALIBRATION
-----------------------------
1. Open the video in an image viewer or cv2.imshow().
2. Pick four clearly identifiable pitch landmarks visible throughout the
   clip (e.g. penalty-area corners, centre-circle intersections).
3. Record their (x, y) pixel coordinates in top-left → top-right →
   bottom-right → bottom-left order.
4. Add an entry to CALIBRATIONS below.
5. Optionally set court_width / court_length if the visible area differs
   from the defaults (68 m × 23.32 m).
"""

import numpy as np


# Default real-world dimensions (metres) for the visible pitch region.
DEFAULT_COURT_WIDTH = 68
DEFAULT_COURT_LENGTH = 23.32


CALIBRATIONS = {
    "100": {
        "pixel_vertices": np.array([
            [110, 1035],
            [265,  275],
            [910,  260],
            [1640, 915],
        ], dtype=np.float32),
        "court_width": DEFAULT_COURT_WIDTH,
        "court_length": DEFAULT_COURT_LENGTH,
    },
    # Example — uncomment and fill when calibrated:
    # "99": {
    #     "pixel_vertices": np.array([
    #         [...], [...], [...], [...]
    #     ], dtype=np.float32),
    #     "court_width": 68,
    #     "court_length": 23.32,
    # },
}


def load_calibration(key: str) -> dict | None:
    """Return calibration dict for *key*, or None if not registered."""
    return CALIBRATIONS.get(key)


def has_valid_calibration(key: str) -> bool:
    return key in CALIBRATIONS


def resolve_calibration_key(video_path: str, explicit_key: str = "") -> str:
    """Determine the calibration key to use.

    Priority:
      1. An explicitly provided key (from CLI / config).
      2. The video filename stem (e.g. ``/path/to/100.mp4`` → ``"100"``).

    Returns the key string (may or may not exist in the registry).
    """
    if explicit_key:
        return explicit_key
    from pathlib import Path
    return Path(video_path).stem
