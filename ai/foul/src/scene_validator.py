"""
Football scene validation gate — rejects out-of-domain clips BEFORE foul inference.

Heuristics (no extra model needed):
  1. Frame validity    — enough non-black/non-white/non-uniform frames
  2. Green pitch ratio — football pitches have significant green area
  3. Person detection  — enough people / motion for a football incident
  4. Motion energy     — clip has sufficient inter-frame movement
  5. Color diversity   — real footage has varied colour distribution
  6. Duration sanity   — clip is within expected length range

Each check returns a pass/fail + score. If too many fail, the clip is rejected.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import List, Tuple

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# ── Thresholds (tuned to be permissive — only reject obviously bad clips) ─────

MIN_CLIP_DURATION_SEC = 0.5      # Reject clips shorter than 0.5s
MAX_CLIP_DURATION_SEC = 120.0    # Reject clips longer than 2 minutes
MIN_FRAME_COUNT = 3              # Need at least 3 valid frames

# Green-pitch detection (HSV mask)
GREEN_HUE_LOW, GREEN_HUE_HIGH = 30, 85       # Hue range for green
GREEN_SAT_MIN = 30                             # Minimum saturation
GREEN_VAL_MIN = 30                             # Minimum value (brightness)
MIN_GREEN_RATIO = 0.06                         # At least 6% green in frame

# Frame validity
MAX_UNIFORM_RATIO = 0.85   # If >85% of a frame is a single color → invalid
MIN_VALID_FRAME_RATIO = 0.5  # At least 50% of sampled frames must be valid

# Motion
MIN_MOTION_ENERGY = 2.0     # Mean absolute frame diff (per pixel, 0-255 scale)

# Color diversity (number of distinct hue bins with >1% coverage)
MIN_HUE_BINS = 3            # Real footage usually has 5+ distinct hue bins

# Person / foreground presence — use simple contour-based check
MIN_FOREGROUND_RATIO = 0.03    # At least 3% of frame is foreground movement

# Overall gate: need this many sub-checks to pass out of total
PASS_THRESHOLD = 3   # Out of 6 checks, at least 3 must pass


@dataclass
class ValidationResult:
    """Result of the football scene validation gate."""
    is_valid: bool
    checks_passed: int
    checks_total: int
    reason: str                           # human-readable summary
    details: dict = field(default_factory=dict)  # per-check results


def validate_football_scene(
    video_path: str,
    sample_count: int = 8,
) -> ValidationResult:
    """
    Run multi-heuristic validation on a video clip.

    Args:
        video_path: path to the clip file
        sample_count: how many frames to sample for analysis

    Returns:
        ValidationResult with pass/fail and diagnostic details
    """
    checks = {}
    frames = _load_sample_frames(video_path, sample_count)

    # ── Check 0: Basic video readability ──────────────────────────────
    if frames is None or len(frames) < MIN_FRAME_COUNT:
        return ValidationResult(
            is_valid=False, checks_passed=0, checks_total=6,
            reason="Clip is unreadable or has too few frames.",
            details={"frame_count": 0 if frames is None else len(frames)},
        )

    # ── Check 1: Clip duration ────────────────────────────────────────
    duration = _get_duration(video_path)
    dur_ok = (duration is not None
              and MIN_CLIP_DURATION_SEC <= duration <= MAX_CLIP_DURATION_SEC)
    checks["duration"] = {
        "passed": dur_ok,
        "value": round(duration, 2) if duration else None,
        "range": [MIN_CLIP_DURATION_SEC, MAX_CLIP_DURATION_SEC],
    }

    # ── Check 2: Frame validity (not uniform/blank) ───────────────────
    valid_count = sum(1 for f in frames if not _is_uniform_frame(f))
    valid_ratio = valid_count / len(frames)
    frame_ok = valid_ratio >= MIN_VALID_FRAME_RATIO
    checks["frame_validity"] = {
        "passed": frame_ok,
        "valid_frames": valid_count,
        "total_frames": len(frames),
        "ratio": round(valid_ratio, 3),
    }

    # ── Check 3: Green pitch presence ─────────────────────────────────
    green_ratios = [_green_ratio(f) for f in frames]
    mean_green = float(np.mean(green_ratios))
    max_green = float(np.max(green_ratios))
    # Use max_green — even if some frames are close-ups, at least one should show pitch
    green_ok = max_green >= MIN_GREEN_RATIO
    checks["green_pitch"] = {
        "passed": green_ok,
        "mean_green": round(mean_green, 4),
        "max_green": round(max_green, 4),
        "threshold": MIN_GREEN_RATIO,
    }

    # ── Check 4: Motion energy ────────────────────────────────────────
    motion = _motion_energy(frames)
    motion_ok = motion >= MIN_MOTION_ENERGY
    checks["motion"] = {
        "passed": motion_ok,
        "energy": round(motion, 3),
        "threshold": MIN_MOTION_ENERGY,
    }

    # ── Check 5: Color diversity ──────────────────────────────────────
    hue_bins = _hue_diversity(frames)
    color_ok = hue_bins >= MIN_HUE_BINS
    checks["color_diversity"] = {
        "passed": color_ok,
        "hue_bins": hue_bins,
        "threshold": MIN_HUE_BINS,
    }

    # ── Check 6: Foreground / Person presence ─────────────────────────
    fg_ratio = _foreground_ratio(frames)
    fg_ok = fg_ratio >= MIN_FOREGROUND_RATIO
    checks["foreground"] = {
        "passed": fg_ok,
        "ratio": round(fg_ratio, 4),
        "threshold": MIN_FOREGROUND_RATIO,
    }

    # ── Aggregate decision ────────────────────────────────────────────
    passed = sum(1 for c in checks.values() if c["passed"])
    total = len(checks)
    is_valid = passed >= PASS_THRESHOLD

    if not is_valid:
        failed = [k for k, v in checks.items() if not v["passed"]]
        reason = f"Clip failed validation ({passed}/{total} checks). Failed: {', '.join(failed)}."
    else:
        reason = f"Clip passed validation ({passed}/{total} checks)."

    logger.info(
        "Scene validation for %s: %s (%d/%d checks)",
        video_path, "PASS" if is_valid else "REJECT", passed, total,
    )

    return ValidationResult(
        is_valid=is_valid,
        checks_passed=passed,
        checks_total=total,
        reason=reason,
        details=checks,
    )


# ── Helpers ───────────────────────────────────────────────────────────────────


def _load_sample_frames(
    video_path: str, sample_count: int
) -> list[np.ndarray] | None:
    """Load uniformly sampled frames from a video as BGR numpy arrays."""
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return None

    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if total <= 0:
        # Frame count unreliable — read all frames
        all_frames = []
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            all_frames.append(frame)
            if len(all_frames) > 5000:  # safety cap
                break
        cap.release()
        if not all_frames:
            return None
        total = len(all_frames)
        indices = np.round(np.linspace(0, total - 1, min(sample_count, total))).astype(int)
        return [all_frames[i] for i in indices]

    indices = np.round(np.linspace(0, total - 1, min(sample_count, total))).astype(int)
    frames = []
    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ret, frame = cap.read()
        if ret:
            frames.append(frame)
    cap.release()
    return frames if frames else None


def _get_duration(video_path: str) -> float | None:
    """Get clip duration in seconds via OpenCV."""
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return None
    fps = cap.get(cv2.CAP_PROP_FPS)
    total = cap.get(cv2.CAP_PROP_FRAME_COUNT)
    cap.release()
    if fps > 0 and total > 0:
        return total / fps
    return None


def _is_uniform_frame(frame: np.ndarray) -> bool:
    """Check if a frame is mostly one color (blank/black/white/UI)."""
    # Resize to speed up analysis
    small = cv2.resize(frame, (64, 64))
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    # Count pixels that match the most common value (within ±10)
    median_val = int(np.median(gray))
    close = np.abs(gray.astype(int) - median_val) < 12
    ratio = close.sum() / close.size
    return ratio > MAX_UNIFORM_RATIO


def _green_ratio(frame: np.ndarray) -> float:
    """Fraction of pixels that are 'green' (grass/pitch) in HSV space."""
    small = cv2.resize(frame, (128, 128))
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    mask = (
        (hsv[:, :, 0] >= GREEN_HUE_LOW) & (hsv[:, :, 0] <= GREEN_HUE_HIGH)
        & (hsv[:, :, 1] >= GREEN_SAT_MIN)
        & (hsv[:, :, 2] >= GREEN_VAL_MIN)
    )
    return float(mask.sum()) / mask.size


def _motion_energy(frames: list[np.ndarray]) -> float:
    """Mean absolute difference between consecutive frames (grayscale)."""
    if len(frames) < 2:
        return 0.0
    diffs = []
    for i in range(1, len(frames)):
        g1 = cv2.cvtColor(cv2.resize(frames[i - 1], (64, 64)), cv2.COLOR_BGR2GRAY).astype(float)
        g2 = cv2.cvtColor(cv2.resize(frames[i], (64, 64)), cv2.COLOR_BGR2GRAY).astype(float)
        diffs.append(np.abs(g2 - g1).mean())
    return float(np.mean(diffs))


def _hue_diversity(frames: list[np.ndarray]) -> int:
    """Count distinct hue bins (18 bins = 10° each) with >1% coverage across sampled frames."""
    all_hues = []
    for frame in frames:
        small = cv2.resize(frame, (64, 64))
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        # Only consider pixels with enough saturation to have meaningful hue
        mask = hsv[:, :, 1] > 25
        if mask.sum() > 0:
            all_hues.append(hsv[:, :, 0][mask])
    if not all_hues:
        return 0
    combined = np.concatenate(all_hues)
    hist, _ = np.histogram(combined, bins=18, range=(0, 180))
    threshold = 0.01 * combined.size
    return int(np.sum(hist > threshold))


def _foreground_ratio(frames: list[np.ndarray]) -> float:
    """Estimate foreground object ratio via frame differencing (proxy for people)."""
    if len(frames) < 2:
        return 0.0
    ratios = []
    for i in range(1, len(frames)):
        g1 = cv2.cvtColor(cv2.resize(frames[i - 1], (128, 128)), cv2.COLOR_BGR2GRAY)
        g2 = cv2.cvtColor(cv2.resize(frames[i], (128, 128)), cv2.COLOR_BGR2GRAY)
        diff = cv2.absdiff(g1, g2)
        # Threshold to find moving objects
        _, thresh = cv2.threshold(diff, 25, 255, cv2.THRESH_BINARY)
        ratios.append(float(thresh.sum() / 255) / thresh.size)
    return float(np.mean(ratios))
