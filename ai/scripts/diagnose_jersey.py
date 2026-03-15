"""Quick jersey prediction diagnostic — check confidence & bias."""
import sys, torch, numpy as np
from pathlib import Path
from collections import Counter

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from Jersey.jersey_recogniser import JerseyRecogniser
from YOLO26.utils.video_utils import read_video
from YOLO26.trackers.tracker import Tracker

frames = read_video(str(ROOT / "YOLO26/Video_FIle/100.mp4"))
print(f"Frames: {len(frames)}, shape: {frames[0].shape}")

tracker = Tracker(str(ROOT / "YOLO26/model/yolo26s.pt"))
tracks = tracker.get_object_tracks(
    frames, read_from_stub=True,
    stub_path=str(ROOT / "YOLO26/stubs/track_stubs.pkl"),
)

jr = JerseyRecogniser(conf_threshold=0.0)  # accept ALL for analysis

all_confs = []
all_preds = []
track_raw = {}  # {tid: [(pred, conf), ...]}

# Sample every 5th frame for speed
sample_every = 5
for fn in range(0, len(tracks["players"]), sample_every):
    pt = tracks["players"][fn]
    for tid, info in pt.items():
        bb = info["bbox"]
        x1, y1, x2, y2 = [int(v) for v in bb]
        x1 = max(0, x1); y1 = max(0, y1)
        x2 = min(frames[fn].shape[1], x2)
        y2 = min(frames[fn].shape[0], y2)
        h = y2 - y1
        w = x2 - x1
        y2c = y2  # full bbox — model was trained on full-body crops
        if w > 15 and y2c > y1 and h > 40:
            crop = frames[fn][y1:y2c, x1:x2]
            pred, conf = jr.predict_crop(crop)
            all_confs.append(conf)
            all_preds.append(pred)
            if tid not in track_raw:
                track_raw[tid] = []
            track_raw[tid].append((pred, conf))

print(f"\n=== DIAGNOSTICS (sampled every {sample_every} frames) ===")
print(f"Total crop predictions: {len(all_preds)}")
c = np.array(all_confs)
print(f"Confidence: min={c.min():.4f} max={c.max():.4f} mean={c.mean():.4f} median={np.median(c):.4f}")

bins = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]
hist, _ = np.histogram(c, bins=bins)
print("\nConfidence histogram:")
for i in range(len(bins) - 1):
    bar = "#" * (hist[i] // 10)
    print(f"  [{bins[i]:.1f}-{bins[i+1]:.1f}): {hist[i]:5d} ({hist[i]/len(c)*100:5.1f}%) {bar}")

pc = Counter(all_preds)
print("\nTop 15 predicted numbers (across all crops):")
for n, cnt in pc.most_common(15):
    print(f"  #{n:2d}: {cnt:5d} ({cnt/len(all_preds)*100:5.1f}%)")

# Per-track details
print("\nPer-track analysis:")
for tid in sorted(track_raw.keys()):
    items = track_raw[tid]
    preds_only = [p for p, _ in items]
    confs_only = [c for _, c in items]
    total = len(items)
    counter = Counter(preds_only)
    best_num, best_cnt = counter.most_common(1)[0]
    ratio = best_cnt / total
    avg_conf = np.mean(confs_only)
    high_conf = sum(1 for cc in confs_only if cc > 0.7)
    print(f"  Track {tid:3d}: vote=#{best_num:2d} ({best_cnt}/{total}={ratio:.0%}) "
          f"avg_conf={avg_conf:.3f} high_conf(>0.7)={high_conf}/{total} "
          f"top3={counter.most_common(3)}")
