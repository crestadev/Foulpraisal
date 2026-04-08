"""
Configuration for the YOLO26 football analysis pipeline.

Provides CLI argument parsing and a PipelineConfig dataclass that
centralises every tuneable parameter.  Importing this module without
calling ``parse_args()`` gives safe defaults.
"""

import argparse
from dataclasses import dataclass, field
from pathlib import Path

_BASE_DIR = Path(__file__).resolve().parent
_MODELS_DIR = _BASE_DIR.parent / "using_models"


@dataclass
class PipelineConfig:
    # ── Paths ──────────────────────────────────────────────────────────
    input_video: Path = _BASE_DIR / "Video_FIle" / "100.mp4"
    output_video: Path = _BASE_DIR / "output_videos" / "output_video.avi"
    model_path: Path = _MODELS_DIR / "yolo_detection" / "best.pt"
    cache_dir: Path = _BASE_DIR / "stubs"

    # ── Cache / stub control ───────────────────────────────────────────
    use_cache: bool = False

    # ── Calibration ────────────────────────────────────────────────────
    calibration_key: str = ""        # e.g. "100" — empty = auto-detect from filename

    # ── Speed / distance analytics ─────────────────────────────────────
    enable_speed_distance: bool = True
    frame_window: int = 12
    max_speed_kmh: float = 40.0

    # ── Debug / logging ────────────────────────────────────────────────
    debug: bool = False


def parse_args(argv=None) -> PipelineConfig:
    p = argparse.ArgumentParser(description="YOLO26 Football Analysis Pipeline")

    p.add_argument("--input",   type=str, default=str(_BASE_DIR / "Video_FIle" / "100.mp4"),
                   help="Path to input football video")
    p.add_argument("--output",  type=str, default=str(_BASE_DIR / "output_videos" / "output_video.avi"),
                   help="Path for annotated output video")
    p.add_argument("--model",   type=str, default=str(_MODELS_DIR / "yolo_detection" / "best.pt"),
                   help="Path to YOLO model weights")
    p.add_argument("--cache-dir", type=str, default=str(_BASE_DIR / "stubs"),
                   help="Directory for tracker / camera stub caches")
    p.add_argument("--use-cache", action="store_true",
                   help="Attempt to load cached stubs (validated against current video)")
    p.add_argument("--calibration-key", type=str, default="",
                   help="Key in calibrations registry (default: auto-detect from video name)")
    p.add_argument("--enable-speed-distance", action="store_true", default=True,
                   help="Compute speed/distance when calibration is valid (default: True)")
    p.add_argument("--no-speed-distance", dest="enable_speed_distance", action="store_false",
                   help="Skip speed/distance even if calibration exists")
    p.add_argument("--frame-window", type=int, default=12,
                   help="Frame window for speed estimation (default: 12)")
    p.add_argument("--max-speed-kmh", type=float, default=40.0,
                   help="Maximum realistic speed in km/h (default: 40)")
    p.add_argument("--debug", action="store_true",
                   help="Enable verbose debug logging")

    args = p.parse_args(argv)

    return PipelineConfig(
        input_video=Path(args.input),
        output_video=Path(args.output),
        model_path=Path(args.model),
        cache_dir=Path(args.cache_dir),
        use_cache=args.use_cache,
        calibration_key=args.calibration_key,
        enable_speed_distance=args.enable_speed_distance,
        frame_window=args.frame_window,
        max_speed_kmh=args.max_speed_kmh,
        debug=args.debug,
    )
