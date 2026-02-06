"""
ByteTrack + Deep ReID for SoccerNet Tracking

Replaces HSV histogram features with OSNet deep embeddings.
Runs tracking on all SNMOT sequences and saves results for TrackEval.

Usage:
    cd "C:/Users/ultra 9/Desktop/FYP/ai"
    .\\venv\\Scripts\\Activate.ps1
    .\\venv\\Scripts\\python.exe -u scripts/run_bytetrack_deepreid.py
"""

import os
import sys
import glob
import subprocess
import numpy as np
import cv2
import json
from datetime import datetime

# ============================================================================
# PATHS
# ============================================================================
PROJECT_ROOT = r"C:\Users\ultra 9\Desktop\FYP\ai"
BYTETRACK_ROOT = os.path.join(PROJECT_ROOT, "ByteTrack")
SCRIPTS_ROOT = os.path.join(PROJECT_ROOT, "scripts")
DATA_ROOT = os.path.join(PROJECT_ROOT, "datasets", "SoccerNet", "tracking", "train", "train")
OUTPUT_ROOT = os.path.join(PROJECT_ROOT, "outputs", "soccernet_results")
TRACKEVAL_ROOT = os.path.join(PROJECT_ROOT, "TrackEval")
EVAL_SCRIPT = os.path.join(TRACKEVAL_ROOT, "eval_soccernet.py")

# Add paths
if BYTETRACK_ROOT not in sys.path:
    sys.path.insert(0, BYTETRACK_ROOT)
if SCRIPTS_ROOT not in sys.path:
    sys.path.insert(0, SCRIPTS_ROOT)

from yolox.tracker.byte_tracker import BYTETracker
from deep_reid_extractor import DeepReIDExtractor

# ============================================================================
# CONFIGURATION
# ============================================================================
# Sweep configurations: (w_iou, w_app, name)
SWEEP_CONFIGS = [
    {"w_iou": 0.80, "w_app": 0.20, "name": "deepreid_w80_20"},
    {"w_iou": 0.75, "w_app": 0.25, "name": "deepreid_w75_25"},
    {"w_iou": 0.70, "w_app": 0.30, "name": "deepreid_w70_30"},
    {"w_iou": 0.65, "w_app": 0.35, "name": "deepreid_w65_35"},
    {"w_iou": 0.60, "w_app": 0.40, "name": "deepreid_w60_40"},
]

# Single config mode (set to None for sweep)
# SINGLE_CONFIG = {"w_iou": 0.70, "w_app": 0.30, "name": "bytetrack_det_deepreid"}
SINGLE_CONFIG = None  # Run sweep mode


class TrackerArgs:
    """Tracker configuration."""
    track_thresh = 0.05
    track_buffer = 180
    match_thresh = 1.0
    mot20 = False


# ============================================================================
# UTILITY FUNCTIONS
# ============================================================================
def load_mot_txt(path: str) -> np.ndarray:
    """Load MOT format: frame, id, x, y, w, h, conf, -1, -1, -1"""
    rows = []
    with open(path, "r") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            parts = line.split(",")
            vals = [float(x) for x in parts[:10]]
            rows.append(vals)
    if not rows:
        return np.zeros((0, 10), dtype=np.float32)
    return np.array(rows, dtype=np.float32)


def read_seqinfo(path: str):
    """Read imWidth/imHeight from seqinfo.ini"""
    w = h = None
    if not os.path.isfile(path):
        return 1920, 1080
    with open(path, "r") as f:
        for line in f:
            line = line.strip()
            if line.startswith("imWidth="):
                w = int(line.split("=")[1])
            elif line.startswith("imHeight="):
                h = int(line.split("=")[1])
    return w or 1920, h or 1080


# ============================================================================
# TRACKING FOR ONE SEQUENCE
# ============================================================================
def run_sequence(
    seq_dir: str,
    tracker: BYTETracker,
    extractor: DeepReIDExtractor,
    out_dir: str,
    verbose: bool = False
) -> bool:
    """Run tracking on one sequence with deep ReID features."""
    name = os.path.basename(seq_dir)
    det_path = os.path.join(seq_dir, "det", "det.txt")
    seqinfo_path = os.path.join(seq_dir, "seqinfo.ini")
    img_dir = os.path.join(seq_dir, "img1")

    if not os.path.exists(det_path) or not os.path.exists(seqinfo_path) or not os.path.isdir(img_dir):
        return False

    W, H = read_seqinfo(seqinfo_path)
    det = load_mot_txt(det_path)
    if det.shape[0] == 0:
        return False

    det = det[np.argsort(det[:, 0])]
    frames = det[:, 0].astype(int)

    out_rows = []
    for frame_id in range(frames.min(), frames.max() + 1):
        inds = np.where(frames == frame_id)[0]
        frame_det = det[inds]

        if frame_det.shape[0] == 0:
            online_targets = tracker.update(
                np.empty((0, 5), dtype=np.float32), [H, W], [H, W]
            )
        else:
            # Convert [x, y, w, h] to [x1, y1, x2, y2]
            x, y, w, h, s = frame_det[:, 2], frame_det[:, 3], frame_det[:, 4], frame_det[:, 5], frame_det[:, 6]
            x1, y1, x2, y2 = x, y, x + w, y + h
            dets = np.stack([x1, y1, x2, y2, s], axis=1).astype(np.float32)

            # Load image and extract deep features
            img_path = os.path.join(img_dir, f"{frame_id:06d}.jpg")
            img = cv2.imread(img_path)

            det_features = None
            if img is not None and dets.shape[0] > 0:
                # Extract deep ReID features
                det_features = extractor.extract(img, dets[:, :4])
                
                # Debug: print feature shape for first 2 frames of first 2 sequences
                if verbose and frame_id <= 2:
                    print(f"  Frame {frame_id}: {dets.shape[0]} dets, features shape: {det_features.shape}")

            online_targets = tracker.update(dets, [H, W], [H, W], det_features)

        for t in online_targets:
            tlwh = t.tlwh
            out_rows.append([
                frame_id, t.track_id,
                tlwh[0], tlwh[1], tlwh[2], tlwh[3],
                getattr(t, "score", 1.0), -1, -1, -1
            ])

    out_path = os.path.join(out_dir, f"{name}.txt")
    np.savetxt(
        out_path,
        np.array(out_rows, dtype=np.float32),
        fmt="%.0f,%.0f,%.6f,%.6f,%.6f,%.6f,%.6f,%.0f,%.0f,%.0f"
    )
    return True


# ============================================================================
# RUN ONE CONFIGURATION
# ============================================================================
def run_config(config: dict, extractor: DeepReIDExtractor, verbose_seqs: int = 2):
    """Run tracking for all sequences with given config."""
    w_iou = config["w_iou"]
    w_app = config["w_app"]
    tracker_name = config["name"]
    out_dir = os.path.join(OUTPUT_ROOT, tracker_name)
    os.makedirs(out_dir, exist_ok=True)

    print(f"\n{'='*60}")
    print(f"CONFIG: {tracker_name}")
    print(f"  w_iou={w_iou}, w_app={w_app}")
    print(f"  Output: {out_dir}")
    print(f"{'='*60}")

    seqs = sorted([d for d in glob.glob(os.path.join(DATA_ROOT, "SNMOT-*")) if os.path.isdir(d)])
    print(f"Found {len(seqs)} sequences")

    success = 0
    for i, seq_dir in enumerate(seqs):
        seq_name = os.path.basename(seq_dir)
        verbose = (i < verbose_seqs)  # Verbose for first N sequences
        
        # Create fresh tracker per sequence
        args = TrackerArgs()
        tracker = BYTETracker(args, frame_rate=25, w_iou=w_iou, w_app=w_app, app_thresh=0.50)
        
        if verbose:
            print(f"\n[{i+1}/{len(seqs)}] {seq_name} (verbose)")
        
        if run_sequence(seq_dir, tracker, extractor, out_dir, verbose=verbose):
            success += 1
        
        if (i + 1) % 10 == 0 and not verbose:
            print(f"  Processed {i+1}/{len(seqs)}...")

    print(f"\nCompleted {success}/{len(seqs)} sequences")
    return tracker_name


# ============================================================================
# EVALUATE WITH TRACKEVAL
# ============================================================================
def evaluate_tracker(tracker_name: str) -> dict:
    """Evaluate tracker using TrackEval."""
    print(f"\nEvaluating {tracker_name}...")
    
    cmd = [
        sys.executable,
        EVAL_SCRIPT,
        "--tracker", tracker_name
    ]

    try:
        result = subprocess.run(
            cmd,
            cwd=TRACKEVAL_ROOT,
            capture_output=True,
            text=True,
            timeout=600
        )
        if result.returncode != 0:
            print(f"WARNING: TrackEval returned non-zero: {result.returncode}")
            print(result.stderr[:500] if result.stderr else "")
    except subprocess.TimeoutExpired:
        print(f"ERROR: TrackEval timed out")
    except Exception as e:
        print(f"ERROR: {e}")

    # Read summary
    summary_path = os.path.join(OUTPUT_ROOT, tracker_name, "pedestrian_summary.txt")
    if os.path.exists(summary_path):
        with open(summary_path, "r") as f:
            lines = f.readlines()
            if len(lines) >= 2:
                header = lines[0].strip().split()
                values = lines[1].strip().split()
                metrics = {}
                for h, v in zip(header, values):
                    try:
                        metrics[h] = float(v)
                    except:
                        metrics[h] = v
                return metrics
    return {}


# ============================================================================
# MAIN
# ============================================================================
def main():
    print("="*70)
    print("ByteTrack + Deep ReID (OSNet) for SoccerNet Tracking")
    print("="*70)
    print(f"Python: {sys.executable}")
    print(f"Project root: {PROJECT_ROOT}")
    print(f"Data root: {DATA_ROOT}")
    
    # Verify paths
    if not os.path.isdir(DATA_ROOT):
        print(f"ERROR: Data root not found: {DATA_ROOT}")
        sys.exit(1)

    # Initialize deep feature extractor
    print("\nInitializing deep ReID extractor...")
    extractor = DeepReIDExtractor(model_name='osnet_x0_25')
    
    # Determine configs to run
    if SINGLE_CONFIG is not None:
        configs = [SINGLE_CONFIG]
    else:
        configs = SWEEP_CONFIGS
    
    print(f"\nRunning {len(configs)} configuration(s)")
    
    all_results = []
    start_time = datetime.now()

    for config in configs:
        tracker_name = run_config(config, extractor, verbose_seqs=2)
        metrics = evaluate_tracker(tracker_name)
        
        result = {"tracker_name": tracker_name, **config, **metrics}
        all_results.append(result)
        
        if metrics:
            print(f"\n  Results for {tracker_name}:")
            print(f"    HOTA={metrics.get('HOTA', 'N/A'):.3f}, IDF1={metrics.get('IDF1', 'N/A'):.2f}")
            print(f"    MOTA={metrics.get('MOTA', 'N/A'):.2f}, IDSW={metrics.get('IDSW', 'N/A'):.0f}")
            print(f"    IDs={metrics.get('IDs', 'N/A'):.0f}, GT_IDs={metrics.get('GT_IDs', 'N/A'):.0f}")

    elapsed = datetime.now() - start_time
    
    # Save results
    results_file = os.path.join(OUTPUT_ROOT, "deepreid_results.json")
    with open(results_file, "w") as f:
        json.dump(all_results, f, indent=2)

    # Print summary
    print(f"\n{'='*70}")
    print(f"COMPLETED in {elapsed}")
    print(f"{'='*70}")
    
    if len(all_results) > 1:
        # Sort by IDSW (ascending)
        valid = [r for r in all_results if "IDSW" in r]
        if valid:
            sorted_by_idsw = sorted(valid, key=lambda x: x.get("IDSW", 99999))
            print(f"\n{'Config':<25} {'HOTA':>8} {'IDF1':>8} {'MOTA':>8} {'IDSW':>8}")
            print("-"*60)
            for r in sorted_by_idsw:
                print(f"{r['tracker_name']:<25} {r.get('HOTA', 0):>8.3f} {r.get('IDF1', 0):>8.2f} "
                      f"{r.get('MOTA', 0):>8.2f} {r.get('IDSW', 0):>8.0f}")
    
    print(f"\nResults saved to: {results_file}")
    print("Done!")


if __name__ == "__main__":
    main()
