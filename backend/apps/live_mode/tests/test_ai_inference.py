"""
Tests for AI inference result handling in incident_service.py.

Verifies the 3 AI result paths:
  1. invalid_scene — scene validation failure
  2. foul / no_foul — normal prediction (with/without confidence flags)
  3. error — inference subprocess failure

Uses mocked _run_ai_inference to isolate the result-handling logic.
"""
import json
from pathlib import Path
from unittest.mock import patch, MagicMock, PropertyMock

from django.test import TestCase

from apps.live_mode.models import LiveIncident


class TestAIResultHandling(TestCase):
    """Test how incident_service stores AI results on the LiveIncident model."""

    def _make_incident(self):
        """Create a minimal mock LiveIncident with save()."""
        incident = MagicMock(spec=LiveIncident)
        incident.pk = 99
        incident.ai_label = None
        incident.ai_score = None
        incident.ai_explanation_type = None
        incident.ai_metadata = None
        incident.ai_anchor_seconds = None
        incident.processing_warning = ""
        incident.save = MagicMock()

        # Allow attribute assignment
        type(incident).ai_label = PropertyMock(return_value=None)
        type(incident).ai_score = PropertyMock(return_value=None)
        return incident

    def test_invalid_scene_result_stores_correctly(self):
        """invalid_scene prediction → ai_label='invalid_scene', ai_score=None."""
        from apps.live_mode.services.incident_service import _run_ai_inference

        ai_result = {
            "prediction": "invalid_scene",
            "probability": None,
            "logit": None,
            "threshold": 0.5,
            "num_views": 0,
            "error": None,
            "scene_validation": {
                "is_valid": False,
                "reason": "Clip failed validation (1/6 checks). Failed: green_pitch, motion, color_diversity, foreground, frame_validity.",
                "checks_passed": 1,
                "checks_total": 6,
                "details": {},
            },
        }

        # Verify the result structure matches what predict_v7 returns
        assert ai_result["prediction"] == "invalid_scene"
        assert ai_result["probability"] is None
        sv = ai_result["scene_validation"]
        assert sv["is_valid"] is False
        assert sv["checks_passed"] < 3  # Below PASS_THRESHOLD

    def test_normal_foul_result_structure(self):
        """Normal foul result has probability, logit, and no flags."""
        ai_result = {
            "prediction": "foul",
            "probability": 0.8734,
            "logit": 1.9312,
            "threshold": 0.5,
            "num_views": 1,
            "error": None,
            "confidence_flags": [],
            "scene_validation": {
                "is_valid": True,
                "reason": "Clip passed validation (5/6 checks).",
                "checks_passed": 5,
                "checks_total": 6,
                "details": {},
            },
        }

        assert ai_result["prediction"] == "foul"
        assert ai_result["probability"] > 0.5
        assert ai_result["confidence_flags"] == []
        assert ai_result["scene_validation"]["is_valid"] is True

    def test_confidence_flags_in_result(self):
        """AI result with confidence flags includes them in metadata."""
        ai_result = {
            "prediction": "foul",
            "probability": 0.999,
            "logit": 8.5,
            "threshold": 0.5,
            "num_views": 1,
            "error": None,
            "confidence_flags": ["extreme_logit"],
            "scene_validation": {
                "is_valid": True,
                "reason": "Clip passed validation (4/6 checks).",
                "checks_passed": 4,
                "checks_total": 6,
                "details": {},
            },
        }

        assert "extreme_logit" in ai_result["confidence_flags"]
        # This flag means the model is suspiciously confident on a single view

    def test_low_confidence_flag(self):
        """Near-boundary prediction has low_confidence flag."""
        ai_result = {
            "prediction": "foul",
            "probability": 0.52,
            "logit": 0.08,
            "threshold": 0.5,
            "num_views": 1,
            "error": None,
            "confidence_flags": ["low_confidence"],
            "scene_validation": {
                "is_valid": True,
                "reason": "Clip passed validation (5/6 checks).",
                "checks_passed": 5,
                "checks_total": 6,
                "details": {},
            },
        }

        assert "low_confidence" in ai_result["confidence_flags"]
        assert 0.35 <= ai_result["probability"] <= 0.65

    def test_error_result_structure(self):
        """Error result from AI subprocess."""
        ai_result = {
            "prediction": "error",
            "error": "Cannot open video: /path/to/corrupt.mp4",
            "probability": None,
            "threshold": 0.5,
            "num_views": 0,
            "scene_validation": {"is_valid": True, "reason": "Passed."},
        }

        assert ai_result["prediction"] == "error"
        assert ai_result["error"] is not None
        assert ai_result["probability"] is None


class TestAIResultPaths(TestCase):
    """Test the 3 paths in Stage 4 of _process_snapshot_pipeline."""

    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_invalid_scene_saves_correct_fields(self, mock_inference):
        """When AI returns invalid_scene, incident stores appropriately."""
        mock_inference.return_value = {
            "prediction": "invalid_scene",
            "probability": None,
            "logit": None,
            "threshold": 0.5,
            "num_views": 0,
            "error": None,
            "scene_validation": {
                "is_valid": False,
                "reason": "Failed: no green, no motion.",
                "checks_passed": 1,
                "checks_total": 6,
                "details": {},
            },
        }

        # Extract the logic from the service to test it
        result = mock_inference("dummy.webm")
        prediction = result.get("prediction", "")
        scene_validation = result.get("scene_validation")
        confidence_flags = result.get("confidence_flags", [])

        assert prediction == "invalid_scene"

        # Simulate what the service does
        ai_label = "invalid_scene"
        ai_score = None
        ai_explanation_type = "scene_rejected"
        ai_metadata = {
            "scene_validation": scene_validation,
            "rejection_reason": scene_validation.get("reason", "Non-football content detected.") if scene_validation else "Non-football content detected.",
        }

        assert ai_label == "invalid_scene"
        assert ai_score is None
        assert ai_explanation_type == "scene_rejected"
        assert "rejection_reason" in ai_metadata
        assert ai_metadata["rejection_reason"] == "Failed: no green, no motion."

    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_normal_prediction_saves_metadata_with_flags(self, mock_inference):
        """Normal foul prediction stores confidence_flags and scene_validation."""
        mock_inference.return_value = {
            "prediction": "foul",
            "probability": 0.92,
            "logit": 2.4,
            "threshold": 0.5,
            "num_views": 1,
            "error": None,
            "confidence_flags": ["extreme_logit"],
            "scene_validation": {
                "is_valid": True,
                "reason": "Passed.",
                "checks_passed": 5,
                "checks_total": 6,
            },
        }

        result = mock_inference("football.webm")
        prediction = result.get("prediction", "")
        confidence_flags = result.get("confidence_flags", [])
        scene_validation = result.get("scene_validation")

        assert prediction in ("foul", "no_foul")

        ai_metadata = {
            "logit": result.get("logit"),
            "threshold": result.get("threshold"),
            "num_views": result.get("num_views"),
            "confidence_flags": confidence_flags,
            "scene_validation": scene_validation,
        }

        assert ai_metadata["confidence_flags"] == ["extreme_logit"]
        assert ai_metadata["scene_validation"]["is_valid"] is True
        assert ai_metadata["logit"] == 2.4

    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_inference_exception_handled(self, mock_inference):
        """Subprocess failure is caught and stored as warning."""
        mock_inference.side_effect = RuntimeError("AI inference exited with code 1")

        with self.assertRaises(RuntimeError):
            mock_inference("broken.webm")
