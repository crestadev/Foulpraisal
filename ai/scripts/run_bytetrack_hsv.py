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

try:
    from yolox.tracker.byte_tracker import BYTETracker
    _BYTETRACK_IMPORT_ERROR = None
except ModuleNotFoundError as exc:
    BYTETracker = None
    _BYTETRACK_IMPORT_ERROR = exc

from mot_io import load_mot_detections, save_mot_rows
from soccernet_utils import TrackerArgs, read_seqinfo, evaluate_tracker, to_float_str


def extract_hsv_features(image: np.ndarray, bboxes: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    img_h, img_w = image.shape[:2]
    features = []
    for box in bboxes:
        x1, y1, x2, y2 = map(int, box[:4])
        x1 = max(0, min(x1, img_w - 1))
        y1 = max(0, min(y1, img_h - 1))
        x2 = max(0, min(x2, img_w))
        y2 = max(0, min(y2, img_h))
        crop = hsv[y1:y2, x1:x2]
        if crop.size == 0:
            features.append(np.zeros(32, dtype=np.float32))
            continue
        hist = cv2.calcHist([crop], [0], None, [32], [0, 180])
        features.append(cv2.normalize(hist, hist).flatten().astype(np.float32))
    if not features:
        return np.zeros((0, 32), dtype=np.float32)
    return np.stack(features)


def run_sequence(seq_dir: Path, tracker: BYTETracker, out_dir: Path) -> bool:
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
            features = extract_hsv_features(image, dets[:, :4]) if image is not None else None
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


def run_config(seqs, output_dir: Path, w_iou: float, w_app: float, app_thresh: float, label: str):
    output_dir.mkdir(parents=True, exist_ok=True)
    success = 0
    print(f"\n{label}: w_iou={w_iou}, w_app={w_app}, app_thresh={app_thresh}")
    for idx, seq_dir in enumerate(seqs, start=1):
        tracker = BYTETracker(TrackerArgs(), frame_rate=25, w_iou=w_iou, w_app=w_app, app_thresh=app_thresh)
        ok = run_sequence(seq_dir, tracker, output_dir)
        success += int(ok)
        print(f"[{idx}/{len(seqs)}] {seq_dir.name} {'ok' if ok else 'skip'}")
    print(f"Saved: {output_dir} ({success}/{len(seqs)} sequences)")
    return label


def main():
    if BYTETracker is None:
        raise SystemExit(
            "ByteTrack import failed. Install missing dependencies "
            f"(for example `lap`) and retry. Original error: {_BYTETRACK_IMPORT_ERROR}"
        )

    print("=" * 70)
    print("ByteTrack + HSV pipeline")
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

    results_meta = []
    start_time = datetime.now()

    hsv_name = f"hsv_baseline_{RUN_TAG}" if RUN_TAG else "hsv_baseline"
    hsv_dir = OUTPUT_ROOT / hsv_name
    run_config(seqs, hsv_dir, w_iou=0.0, w_app=1.0, app_thresh=0.50, label="HSV baseline")
    metrics = evaluate_tracker(hsv_name)
    results_meta.append({"name": hsv_name, "output_dir": str(hsv_dir), **metrics})
    if metrics:
        print(
            f"  HOTA={to_float_str(metrics.get('HOTA'), '.3f')}, "
            f"IDF1={to_float_str(metrics.get('IDF1'), '.2f')}, "
            f"MOTA={to_float_str(metrics.get('MOTA'), '.2f')}, "
            f"IDSW={to_float_str(metrics.get('IDSW'), '.0f')}"
        )

    gating_root = OUTPUT_ROOT / "gating_sweep"
    for app_thresh in [0.40, 0.45, 0.50, 0.55, 1.0]:
        base_name = f"gated_a{int(app_thresh * 100):02d}_m100_b180"
        run_name = f"{base_name}_{RUN_TAG}" if RUN_TAG else base_name
        out_dir = gating_root / run_name
        run_config(seqs, out_dir, w_iou=0.70, w_app=0.30, app_thresh=app_thresh, label=run_name)
        metrics = evaluate_tracker(f"gating_sweep/{run_name}")
        record = {
            "name": run_name,
            "group": "gating_sweep",
            "w_iou": 0.70,
            "w_app": 0.30,
            "app_thresh": app_thresh,
            "output_dir": str(out_dir),
            **metrics,
        }
        results_meta.append(record)
        if metrics:
            print(
                f"  HOTA={to_float_str(metrics.get('HOTA'), '.3f')}, "
                f"IDF1={to_float_str(metrics.get('IDF1'), '.2f')}, "
                f"MOTA={to_float_str(metrics.get('MOTA'), '.2f')}, "
                f"IDSW={to_float_str(metrics.get('IDSW'), '.0f')}"
            )

    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    meta_file = OUTPUT_ROOT / "gating_sweep_runs.json"
    meta_file.write_text(json.dumps(results_meta, indent=2), encoding="utf-8")
    print(f"\nDone in {datetime.now() - start_time}")
    print(f"Run metadata saved to {meta_file}")


if __name__ == "__main__":
    main()
