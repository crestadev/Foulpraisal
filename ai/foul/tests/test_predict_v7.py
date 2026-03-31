"""
Unit tests for ai/foul/src/predict_v7.py

Tests the predict() pipeline with mocked model + scene validation.
Verifies: invalid_scene path, confidence flags, normal prediction.
"""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest
import torch

FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.predict_v7 import predict, OOD_LOGIT_CEILING, UNCERTAIN_BAND
from src.scene_validator import ValidationResult


# ── Helpers ───────────────────────────────────────────────────────────────────

FAKE_CHECKPOINT = str(FOUL_ROOT / "outputs_v7" / "checkpoints" / "best.pt")
FAKE_CONFIG = str(FOUL_ROOT / "configs" / "v7b_attn.yaml")


def _make_mock_config():
    """Minimal config namespace for tests."""
    cfg = MagicMock()
    cfg.dataset.num_views = 4
    cfg.dataset.clip_len = 16
    cfg.dataset.image_size = 224
    cfg.model.backbone_feature_dim = 512
    cfg.model.num_heads = 4
    cfg.model.head_type = "attention"
    return cfg


def _patch_all(logit_value=1.0, scene_valid=True, scene_reason="Passed.", scene_passed=5, scene_total=6):
    """
    Return a dict of patches for predict() dependencies.
    `logit_value` controls the raw logit the model produces.
    """
    decorators = {}

    # Scene validator
    validation = ValidationResult(
        is_valid=scene_valid,
        checks_passed=scene_passed,
        checks_total=scene_total,
        reason=scene_reason,
        details={"duration": {"passed": True}},
    )
    decorators["scene"] = patch("src.predict_v7.validate_football_scene", return_value=validation)

    # Config loader
    decorators["config"] = patch("src.predict_v7.load_config", return_value=_make_mock_config())

    # Device
    decorators["device"] = patch("src.predict_v7.get_device", return_value=torch.device("cpu"))

    # R2+1D backbone
    fake_backbone = MagicMock()
    fake_backbone.eval.return_value = fake_backbone
    fake_backbone.to.return_value = fake_backbone
    fake_backbone.parameters.return_value = []
    fake_backbone.return_value = torch.randn(1, 512)  # (1, feature_dim)
    decorators["backbone"] = patch("src.predict_v7.r2plus1d_18", return_value=fake_backbone)

    # Classifier head
    fake_head = MagicMock()
    fake_head.eval.return_value = fake_head
    fake_head.to.return_value = fake_head
    fake_head.return_value = torch.tensor(logit_value)
    decorators["head"] = patch("src.predict_v7.build_model_v7", return_value=fake_head)

    # torch.load for checkpoint
    decorators["ckpt"] = patch("src.predict_v7.torch.load", return_value={
        "model_state_dict": {},
        "epoch": 10,
        "best_metric": 0.95,
    })

    # _load_clip
    fake_clip = torch.randn(3, 16, 224, 224)
    decorators["clip"] = patch("src.predict_v7._load_clip", return_value=fake_clip)

    return decorators


# ── Tests ─────────────────────────────────────────────────────────────────────


class TestPredictInvalidScene:
    """Scene validation fails → predict returns 'invalid_scene'."""

    def test_invalid_scene_returns_without_inference(self):
        patches = _patch_all(
            scene_valid=False,
            scene_reason="Failed: no green, no motion.",
            scene_passed=1,
            scene_total=6,
        )

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"] as mock_bb,
            patches["head"],
            patches["ckpt"],
            patches["clip"] as mock_clip,
        ):
            result = predict(
                video_paths=["fake.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
            )

        assert result["prediction"] == "invalid_scene"
        assert result["probability"] is None
        assert result["logit"] is None
        assert result["error"] is None
        assert result["scene_validation"]["is_valid"] is False
        # Model should NOT have been called
        mock_clip.assert_not_called()

    def test_skip_scene_validation_flag(self):
        """With skip_scene_validation=True, inference runs even though scene would fail."""
        patches = _patch_all(logit_value=0.5, scene_valid=False)

        with (
            patches["scene"] as mock_sv,
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patches["clip"],
        ):
            result = predict(
                video_paths=["fake.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
                skip_scene_validation=True,
            )

        # Scene validator should NOT be called when skipped
        mock_sv.assert_not_called()
        # Result should be a normal prediction
        assert result["prediction"] in ("foul", "no_foul")
        assert result["probability"] is not None


class TestPredictNormal:
    """Scene valid → normal foul/no_foul prediction."""

    def test_foul_prediction(self):
        """Logit > 0 with threshold 0.5 → foul."""
        patches = _patch_all(logit_value=2.0)

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patches["clip"],
        ):
            result = predict(
                video_paths=["fake.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
                threshold=0.5,
            )

        assert result["prediction"] == "foul"
        assert result["probability"] > 0.5
        assert result["error"] is None
        assert "confidence_flags" in result
        assert "scene_validation" in result

    def test_no_foul_prediction(self):
        """Large negative logit → no_foul."""
        patches = _patch_all(logit_value=-3.0)

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patches["clip"],
        ):
            result = predict(
                video_paths=["fake.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
            )

        assert result["prediction"] == "no_foul"
        assert result["probability"] < 0.5


class TestConfidenceCalibration:
    """Confidence flags are set correctly."""

    def test_extreme_logit_flagged(self):
        """Single view + logit > OOD_LOGIT_CEILING → extreme_logit flag."""
        patches = _patch_all(logit_value=OOD_LOGIT_CEILING + 2.0)

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patches["clip"],
        ):
            result = predict(
                video_paths=["fake.mp4"],  # single view
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
            )

        assert "extreme_logit" in result["confidence_flags"]

    def test_low_confidence_flagged(self):
        """Probability in uncertain band → low_confidence flag."""
        # logit near 0 → probability near 0.5 → in uncertain band
        patches = _patch_all(logit_value=0.1)

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patches["clip"],
        ):
            result = predict(
                video_paths=["fake.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
            )

        prob = torch.sigmoid(torch.tensor(0.1)).item()
        assert UNCERTAIN_BAND[0] <= prob <= UNCERTAIN_BAND[1]
        assert "low_confidence" in result["confidence_flags"]

    def test_normal_confidence_no_flags(self):
        """Moderate logit, within range → no flags."""
        patches = _patch_all(logit_value=2.0)

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patches["clip"],
        ):
            result = predict(
                video_paths=["fake.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
            )

        assert result["confidence_flags"] == []


class TestPredictError:
    """Error paths in predict()."""

    def test_clip_load_error_returns_error(self):
        patches = _patch_all(logit_value=1.0)

        with (
            patches["scene"],
            patches["config"],
            patches["device"],
            patches["backbone"],
            patches["head"],
            patches["ckpt"],
            patch("src.predict_v7._load_clip", side_effect=RuntimeError("Cannot open video")),
        ):
            result = predict(
                video_paths=["corrupt.mp4"],
                checkpoint_path=FAKE_CHECKPOINT,
                config_path=FAKE_CONFIG,
            )

        assert result["prediction"] == "error"
        assert "Cannot open video" in result["error"]


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
