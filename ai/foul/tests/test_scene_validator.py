"""
Unit tests for ai/foul/src/scene_validator.py

Tests the 6 heuristic checks individually and the aggregate gate.
Uses synthetic numpy arrays — no real video files needed.
"""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch, MagicMock

import cv2
import numpy as np
import pytest

# Allow imports from ai/foul/
FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.scene_validator import (
    ValidationResult,
    validate_football_scene,
    _is_uniform_frame,
    _green_ratio,
    _motion_energy,
    _hue_diversity,
    _foreground_ratio,
    PASS_THRESHOLD,
    MIN_GREEN_RATIO,
    MIN_MOTION_ENERGY,
    MIN_HUE_BINS,
    MIN_FOREGROUND_RATIO,
    MAX_UNIFORM_RATIO,
)


# ── Helper: generate synthetic frames ─────────────────────────────────────────


def _solid_frame(color=(0, 0, 0), size=(240, 320)):
    """Generate a uniform BGR frame (e.g. all-black)."""
    frame = np.full((*size, 3), color, dtype=np.uint8)
    return frame


def _football_frame(size=(240, 320)):
    """Generate a synthetic football-pitch-like frame: green grass + some variety."""
    frame = np.zeros((*size, 3), dtype=np.uint8)
    h, w = size
    # Bottom 70% = green field
    green = np.array([40, 180, 80], dtype=np.uint8)  # BGR green
    frame[int(h * 0.3):, :] = green
    # Top 30% = blue sky
    frame[:int(h * 0.3), :] = [200, 150, 80]  # BGR sky
    # Add some "players" (dark blobs)
    cv2.rectangle(frame, (50, 120), (80, 200), (20, 20, 80), -1)
    cv2.rectangle(frame, (200, 100), (230, 190), (80, 20, 20), -1)
    return frame


def _noisy_frame(size=(240, 320)):
    """Generate a random-noise frame (diverse colors, non-uniform)."""
    rng = np.random.RandomState(42)
    return rng.randint(0, 256, (*size, 3), dtype=np.uint8)


# ── Tests: individual helper functions ────────────────────────────────────────


class TestIsUniformFrame:
    def test_all_black_is_uniform(self):
        frame = _solid_frame((0, 0, 0))
        assert _is_uniform_frame(frame) == True

    def test_all_white_is_uniform(self):
        frame = _solid_frame((255, 255, 255))
        assert _is_uniform_frame(frame) == True

    def test_noisy_frame_is_not_uniform(self):
        frame = _noisy_frame()
        assert _is_uniform_frame(frame) == False

    def test_solid_color_frame_is_uniform(self):
        """A single-color frame (like a UI background) is uniform."""
        frame = _solid_frame((128, 128, 128))
        assert _is_uniform_frame(frame) == True


class TestGreenRatio:
    def test_green_frame_has_high_green(self):
        frame = _solid_frame((40, 180, 40))  # BGR green
        ratio = _green_ratio(frame)
        assert ratio > 0.5

    def test_black_frame_has_no_green(self):
        frame = _solid_frame((0, 0, 0))
        ratio = _green_ratio(frame)
        assert ratio == 0.0

    def test_football_frame_has_some_green(self):
        frame = _football_frame()
        ratio = _green_ratio(frame)
        assert ratio >= MIN_GREEN_RATIO


class TestMotionEnergy:
    def test_identical_frames_have_zero_motion(self):
        frames = [_solid_frame((128, 128, 128))] * 4
        assert _motion_energy(frames) == 0.0

    def test_single_frame_returns_zero(self):
        assert _motion_energy([_noisy_frame()]) == 0.0

    def test_different_frames_have_positive_motion(self):
        rng = np.random.RandomState(0)
        frames = [rng.randint(0, 256, (64, 64, 3), dtype=np.uint8) for _ in range(5)]
        assert _motion_energy(frames) > MIN_MOTION_ENERGY


class TestHueDiversity:
    def test_single_color_has_low_diversity(self):
        frames = [_solid_frame((128, 128, 128))] * 4
        bins = _hue_diversity(frames)
        assert bins < MIN_HUE_BINS

    def test_noisy_frames_have_high_diversity(self):
        rng = np.random.RandomState(7)
        frames = [rng.randint(0, 256, (64, 64, 3), dtype=np.uint8) for _ in range(4)]
        bins = _hue_diversity(frames)
        assert bins >= MIN_HUE_BINS


class TestForegroundRatio:
    def test_no_change_means_no_foreground(self):
        frames = [_solid_frame((100, 100, 100))] * 4
        assert _foreground_ratio(frames) == 0.0

    def test_moving_content_has_foreground(self):
        rng = np.random.RandomState(3)
        frames = [rng.randint(0, 256, (64, 64, 3), dtype=np.uint8) for _ in range(5)]
        assert _foreground_ratio(frames) > MIN_FOREGROUND_RATIO


# ── Tests: full validate_football_scene ───────────────────────────────────────


def _mock_video_capture(frames, fps=30.0, duration=3.0):
    """Create a mock cv2.VideoCapture that returns the given frames."""
    total = len(frames)

    class FakeCap:
        def __init__(self, path):
            self._index = 0
            self._frames = list(frames)

        def isOpened(self):
            return True

        def get(self, prop):
            if prop == cv2.CAP_PROP_FRAME_COUNT:
                return float(total)
            elif prop == cv2.CAP_PROP_FPS:
                return fps
            return 0.0

        def set(self, prop, value):
            if prop == cv2.CAP_PROP_POS_FRAMES:
                self._index = int(value)

        def read(self):
            if self._index < len(self._frames):
                frame = self._frames[self._index]
                self._index += 1
                return True, frame
            return False, None

        def release(self):
            pass

    return FakeCap


class TestValidateFootballScene:
    def test_football_clip_passes(self):
        """Synthetic football-like frames should pass validation."""
        frames = []
        for i in range(30):
            f = _football_frame()
            # Add slight random noise for motion
            noise = np.random.randint(-5, 5, f.shape, dtype=np.int16)
            f = np.clip(f.astype(np.int16) + noise * (i % 3), 0, 255).astype(np.uint8)
            frames.append(f)

        FakeCap = _mock_video_capture(frames, fps=30.0)

        with patch("src.scene_validator.cv2.VideoCapture", FakeCap):
            result = validate_football_scene("fake_football.mp4", sample_count=8)

        assert isinstance(result, ValidationResult)
        assert result.is_valid is True
        assert result.checks_passed >= PASS_THRESHOLD

    def test_blank_clip_rejected(self):
        """All-black frames should fail most checks."""
        frames = [_solid_frame((0, 0, 0))] * 30

        FakeCap = _mock_video_capture(frames, fps=30.0)

        with patch("src.scene_validator.cv2.VideoCapture", FakeCap):
            result = validate_football_scene("fake_blank.mp4", sample_count=8)

        assert result.is_valid is False
        assert result.checks_passed < PASS_THRESHOLD

    def test_static_white_screen_rejected(self):
        """Static white screen (like a slideshow) is rejected."""
        frames = [_solid_frame((255, 255, 255))] * 30

        FakeCap = _mock_video_capture(frames, fps=30.0)

        with patch("src.scene_validator.cv2.VideoCapture", FakeCap):
            result = validate_football_scene("fake_white.mp4")

        assert result.is_valid is False

    def test_unreadable_clip_rejected(self):
        """Clip that can't be opened returns invalid."""

        class FailCap:
            def __init__(self, path):
                pass

            def isOpened(self):
                return False

            def release(self):
                pass

        with patch("src.scene_validator.cv2.VideoCapture", FailCap):
            result = validate_football_scene("nonexistent.mp4")

        assert result.is_valid is False
        assert result.checks_passed == 0

    def test_too_few_frames_rejected(self):
        """Clip with only 1-2 frames is rejected at the frame-count gate."""
        frames = [_football_frame()]
        FakeCap = _mock_video_capture(frames, fps=30.0)

        with patch("src.scene_validator.cv2.VideoCapture", FakeCap):
            result = validate_football_scene("fake_tiny.mp4")

        assert result.is_valid is False

    def test_result_has_details(self):
        """Validation result should contain per-check details."""
        frames = []
        for i in range(30):
            f = _football_frame()
            noise = np.random.randint(-3, 3, f.shape, dtype=np.int16)
            f = np.clip(f.astype(np.int16) + noise * (i % 3), 0, 255).astype(np.uint8)
            frames.append(f)

        FakeCap = _mock_video_capture(frames, fps=30.0)

        with patch("src.scene_validator.cv2.VideoCapture", FakeCap):
            result = validate_football_scene("fake.mp4", sample_count=8)

        assert isinstance(result.details, dict)
        expected_keys = {"duration", "frame_validity", "green_pitch", "motion", "color_diversity", "foreground"}
        assert expected_keys == set(result.details.keys())
        for check in result.details.values():
            assert "passed" in check


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
