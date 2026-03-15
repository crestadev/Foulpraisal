import json
import os
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np


SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
BYTETRACK_ROOT = AI_ROOT / "ByteTrack"
DATA_ROOT = AI_ROOT / "datasets" / "SoccerNet" / "tracking" / "train" / "train"
OUTPUT_ROOT = AI_ROOT / "outputs" / "soccernet_results"
TRACKEVAL_ROOT = AI_ROOT / "TrackEval"
EVAL_SCRIPT = TRACKEVAL_ROOT / "eval_soccernet.py"
DETECTION_SUBDIR = os.environ.get("SN_DET_SUBDIR", "det")
DETECTION_FILE = os.environ.get("SN_DET_FILE", "det.txt")
RUN_TAG = os.environ.get("SN_RUN_TAG", "").strip()

if str(BYTETRACK_ROOT) not in sys.path:
    sys.path.insert(0, str(BYTETRACK_ROOT))
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from deep_reid_extractor import DeepReIDExtractor
try:
    from yolox.tracker.byte_tracker import BYTETracker
    _BYTETRACK_IMPORT_ERROR = None
except ModuleNotFoundError as exc:
    BYTETracker = None
    _BYTETRACK_IMPORT_ERROR = exc

from mot_io import load_mot_detections, save_mot_rows
from soccernet_utils import TrackerArgs, read_seqinfo, evaluate_tracker, to_float_str


SWEEP_CONFIGS = [
    {"w_iou": 0.80, "w_app": 0.20, "name": "deepreid_w80_20"},
    {"w_iou": 0.75, "w_app": 0.25, "name": "deepreid_w75_25"},
    {"w_iou": 0.70, "w_app": 0.30, "name": "deepreid_w70_30"},
    {"w_iou": 0.65, "w_app": 0.35, "name": "deepreid_w65_35"},
    {"w_iou": 0.60, "w_app": 0.40, "name": "deepreid_w60_40"},
    {"w_iou": 0.55, "w_app": 0.45, "name": "deepreid_w55_45"},
    {"w_iou": 0.50, "w_app": 0.50, "name": "deepreid_w50_50"},
]

SINGLE_CONFIG = None


def run_sequence(seq_dir: Path, tracker: BYTETracker, extractor: DeepReIDExtractor, out_dir: Path, verbose: bool):
    det_path = seq_dir / DETECTION_SUBDIR / DETECTION_FILE
    seqinfo_path = seq_dir / "seqinfo.ini"
    img_dir = seq_dir / "img1"
    if not det_path.is_file() or not seqinfo_path.is_file() or not img_dir.is_dir():
        return False

    width, height = read_seqinfo(seqinfo_path)
    detections = load_mot_detections(det_path)
    if detections.shape[0] == 0:
        return False

    frames = detections[:, 0].astype(int)
    out_rows = []

    for frame_id in range(int(frames.min()), int(frames.max()) + 1):
        frame_det = detections[frames == frame_id]
        if frame_det.shape[0] == 0:
            tracks = tracker.update(np.empty((0, 5), dtype=np.float32), [height, width], [height, width], None)
        else:
            x, y, w, h, conf = (
                frame_det[:, 2],
                frame_det[:, 3],
                frame_det[:, 4],
                frame_det[:, 5],
                frame_det[:, 6],
            )
            dets = np.stack([x, y, x + w, y + h, conf], axis=1).astype(np.float32)
            image = cv2.imread(str(img_dir / f"{frame_id:06d}.jpg"))
            features = extractor.extract(image, dets[:, :4]) if image is not None else None
            if verbose and frame_id <= 2 and features is not None:
                print(f"  frame {frame_id}: det={dets.shape[0]}, feat={features.shape}")
            tracks = tracker.update(dets, [height, width], [height, width], features)

        for track in tracks:
            tlwh = track.tlwh
            out_rows.append(
                [
                    frame_id,
                    track.track_id,
                    tlwh[0],
                    tlwh[1],
                    tlwh[2],
                    tlwh[3],
                    getattr(track, "score", 1.0),
                    -1,
                    -1,
                    -1,
                ]
            )

    out_dir.mkdir(parents=True, exist_ok=True)
    save_mot_rows(out_dir / f"{seq_dir.name}.txt", out_rows)
    return True


def run_config(config: dict, extractor: DeepReIDExtractor, seqs):
    tracker_name = f"{config['name']}_{RUN_TAG}" if RUN_TAG else config["name"]
    out_dir = OUTPUT_ROOT / tracker_name
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n{tracker_name}: w_iou={config['w_iou']}, w_app={config['w_app']}")

    success = 0
    for i, seq_dir in enumerate(seqs, start=1):
        tracker = BYTETracker(
            TrackerArgs(),
            frame_rate=25,
            w_iou=config["w_iou"],
            w_app=config["w_app"],
            app_thresh=0.50,
        )
        ok = run_sequence(seq_dir, tracker, extractor, out_dir, verbose=(i <= 2))
        success += int(ok)
        print(f"[{i}/{len(seqs)}] {seq_dir.name} {'ok' if ok else 'skip'}")
    print(f"Saved: {out_dir} ({success}/{len(seqs)} sequences)")
    return tracker_name


def main():
    if BYTETracker is None:
        raise SystemExit(
            "ByteTrack import failed. Install missing dependencies "
            f"(for example `lap`) and retry. Original error: {_BYTETRACK_IMPORT_ERROR}"
        )

    print("=" * 70)
    print("ByteTrack + Deep ReID pipeline")
    print("=" * 70)
    print(f"Python: {sys.executable}")
    print(f"AI root: {AI_ROOT}")
    print(f"Data root: {DATA_ROOT}")
    print(f"Detection source: {DETECTION_SUBDIR}/{DETECTION_FILE}")
    print(f"Run tag: {RUN_TAG or '(none)'}")

    if not DATA_ROOT.is_dir():
        raise SystemExit(f"Data root not found: {DATA_ROOT}")
    seqs = sorted([p for p in DATA_ROOT.glob("SNMOT-*") if p.is_dir()])
    if not seqs:
        raise SystemExit(f"No SNMOT sequences found in {DATA_ROOT}")
    print(f"Found {len(seqs)} sequences")

    print("\nInitializing DeepReID extractor...")
    extractor = DeepReIDExtractor(model_name="osnet_x0_25")
    configs = [SINGLE_CONFIG] if SINGLE_CONFIG is not None else SWEEP_CONFIGS

    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    all_results = []
    start_time = datetime.now()

    for config in configs:
        tracker_name = run_config(config, extractor, seqs)
        metrics = evaluate_tracker(tracker_name)
        record = {"tracker_name": tracker_name, **config, **metrics}
        all_results.append(record)

        if metrics:
            print(
                f"  HOTA={to_float_str(metrics.get('HOTA'), '.3f')}, "
                f"IDF1={to_float_str(metrics.get('IDF1'), '.2f')}, "
                f"MOTA={to_float_str(metrics.get('MOTA'), '.2f')}, "
                f"IDSW={to_float_str(metrics.get('IDSW'), '.0f')}"
            )

    results_file = OUTPUT_ROOT / "deepreid_results.json"
    results_file.write_text(json.dumps(all_results, indent=2), encoding="utf-8")
    print(f"\nDone in {datetime.now() - start_time}")
    print(f"Saved: {results_file}")


if __name__ == "__main__":
    main()
