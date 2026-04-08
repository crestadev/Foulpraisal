"""
Live Mode AI inference — runs existing foul detector on a single clip.
Entry point invoked by the Django backend via subprocess.

Usage (from ai/foul/ as cwd):
    python ../live_mode/run_inference.py --clip /path/to/clip.webm

Returns JSON on stdout:
    {"prediction": "foul"|"no_foul", "probability": 0.82, ...}
"""
import argparse
import json
import sys
from pathlib import Path

# Add foul module to path so we can import src.predict_v7
FOUL_DIR = Path(__file__).resolve().parent.parent / "foul"
if str(FOUL_DIR) not in sys.path:
    sys.path.insert(0, str(FOUL_DIR))


def main():
    parser = argparse.ArgumentParser(description="Live mode foul inference")
    parser.add_argument("--clip", type=str, required=True, help="Path to incident clip")
    parser.add_argument("--checkpoint", type=str, default=None)
    parser.add_argument("--config", type=str, default=None)
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--skip-scene-validation", action="store_true",
                        help="Skip football scene validation gate")
    args = parser.parse_args()

    clip_path = Path(args.clip)
    if not clip_path.is_file():
        result = {"prediction": "error", "error": f"Clip not found: {args.clip}", "probability": None}
        print(json.dumps(result))
        sys.exit(1)

    # Resolve defaults
    checkpoint = args.checkpoint or str(FOUL_DIR.parent / "using_models" / "foul" / "v7c_best.pt")
    config_path = args.config or str(FOUL_DIR / "configs" / "v7b_attn.yaml")

    if not Path(checkpoint).is_file():
        result = {"prediction": "error", "error": f"Checkpoint not found: {checkpoint}", "probability": None}
        print(json.dumps(result))
        sys.exit(1)

    try:
        from src.predict_v7 import predict

        result = predict(
            video_paths=[str(clip_path)],
            checkpoint_path=checkpoint,
            config_path=config_path,
            threshold=args.threshold,
            skip_scene_validation=args.skip_scene_validation,
        )
        print(json.dumps(result))
    except Exception as exc:
        result = {"prediction": "error", "error": str(exc), "probability": None}
        print(json.dumps(result))
        sys.exit(1)


if __name__ == "__main__":
    main()
