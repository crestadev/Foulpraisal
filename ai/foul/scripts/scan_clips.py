"""Scan all video clips in the dataset for corruption/readability.

Usage:
    cd foul/
    python scripts/scan_clips.py

Produces:
    outputs/manifests/blacklist.json   (bad clips)
    outputs/manifests/{split}_manifest.json  (verified good clips)
    outputs/manifests/scan_report.json (summary)
"""
import json
import os
import sys
from pathlib import Path
from collections import Counter

import cv2

try:
    import decord
    decord.bridge.set_bridge("native")
    HAS_DECORD = True
except Exception:
    HAS_DECORD = False

DATASET_ROOT = Path(__file__).resolve().parent.parent / "datasets"
OUTPUT_DIR = Path(__file__).resolve().parent.parent / "outputs" / "manifests"
SPLITS = ["train", "valid", "test"]


def check_clip(path: str) -> dict:
    """Try to open a video and read at least 1 frame. Return status dict."""
    result = {"path": path, "ok": False, "frames": 0, "error": ""}
    # Try decord
    if HAS_DECORD:
        try:
            vr = decord.VideoReader(path, num_threads=1)
            n = len(vr)
            if n > 0:
                _ = vr[0]  # read first frame
                result["ok"] = True
                result["frames"] = n
                return result
            else:
                result["error"] = "decord: 0 frames"
        except Exception as e:
            result["error"] = f"decord: {e}"

    # Fallback: OpenCV
    try:
        cap = cv2.VideoCapture(path)
        if not cap.isOpened():
            result["error"] += " | opencv: cannot open"
            return result
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        ret, frame = cap.read()
        cap.release()
        if ret and frame is not None:
            result["ok"] = True
            result["frames"] = max(n, 1)
        else:
            result["error"] += f" | opencv: no frames (reported {n})"
    except Exception as e:
        result["error"] += f" | opencv: {e}"
    return result


def scan_split(split: str) -> dict:
    """Scan all clips in a split. Returns summary dict."""
    split_dir = DATASET_ROOT / split
    ann_path = split_dir / "annotations.json"
    if not ann_path.exists():
        print(f"  [SKIP] {split}: no annotations.json")
        return {"split": split, "status": "missing"}

    with open(ann_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    actions = data.get("Actions", {})

    good_clips = []
    bad_clips = []
    action_stats = {"total": len(actions), "with_clips": 0, "no_clips": 0}
    view_counts = Counter()
    label_counts = Counter()

    for aid, ann in actions.items():
        clips = ann.get("Clips", [])
        action_good = []
        action_bad = []

        offence = ann.get("Offence", "").strip()
        if offence in ("Offence", "Between"):
            label = 1
        elif offence == "No offence":
            label = 0
        else:
            label = -1
        label_counts[label] += 1

        for cm in clips:
            clip_name = cm["Url"].split("/")[-1]
            clip_path = split_dir / f"action_{aid}" / f"{clip_name}.mp4"
            if not clip_path.exists():
                bad_clips.append({
                    "split": split, "action_id": str(aid),
                    "clip": clip_name, "path": str(clip_path),
                    "frames": 0, "error": "file not found",
                })
                action_bad.append(clip_name)
                continue

            status = check_clip(str(clip_path))
            if status["ok"]:
                good_clips.append({
                    "split": split, "action_id": str(aid),
                    "clip": clip_name, "path": str(clip_path),
                    "frames": status["frames"],
                    "camera_type": cm.get("Camera type", ""),
                    "label": label,
                })
                action_good.append(clip_name)
            else:
                bad_clips.append({
                    "split": split, "action_id": str(aid),
                    "clip": clip_name, "path": str(clip_path),
                    "frames": status["frames"], "error": status["error"],
                })
                action_bad.append(clip_name)

        n_good = len(action_good)
        if n_good > 0:
            action_stats["with_clips"] += 1
            view_counts[n_good] += 1
        else:
            action_stats["no_clips"] += 1

    print(f"  {split}: {len(good_clips)} good clips, {len(bad_clips)} bad clips, "
          f"{action_stats['with_clips']} usable actions, "
          f"labels: foul={label_counts.get(1,0)}, no_foul={label_counts.get(0,0)}, invalid={label_counts.get(-1,0)}")
    print(f"    view distribution: {dict(sorted(view_counts.items()))}")

    return {
        "split": split,
        "good_clips": good_clips,
        "bad_clips": bad_clips,
        "action_stats": action_stats,
        "view_distribution": dict(sorted(view_counts.items())),
        "label_counts": {"foul": label_counts.get(1, 0), "no_foul": label_counts.get(0, 0), "invalid": label_counts.get(-1, 0)},
    }


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    print("Dataset scan starting...")
    print(f"  Root: {DATASET_ROOT}")

    all_bad = []
    all_results = {}

    for split in SPLITS:
        print(f"\nScanning {split}...")
        result = scan_split(split)
        if result.get("status") == "missing":
            continue
        all_results[split] = result
        all_bad.extend(result["bad_clips"])

        # Save per-split manifest
        manifest = {
            "split": split,
            "total_good_clips": len(result["good_clips"]),
            "total_bad_clips": len(result["bad_clips"]),
            "clips": result["good_clips"],
        }
        mpath = OUTPUT_DIR / f"{split}_manifest.json"
        with open(mpath, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2)
        print(f"  Saved: {mpath}")

    # Save blacklist
    bl = {"bad_clips": all_bad, "total": len(all_bad)}
    bl_path = OUTPUT_DIR / "blacklist.json"
    with open(bl_path, "w", encoding="utf-8") as f:
        json.dump(bl, f, indent=2)
    print(f"\nBlacklist: {len(all_bad)} bad clips -> {bl_path}")

    # Save scan report
    report = {
        "dataset_root": str(DATASET_ROOT),
        "splits": {},
    }
    for split, result in all_results.items():
        report["splits"][split] = {
            "good_clips": len(result["good_clips"]),
            "bad_clips": len(result["bad_clips"]),
            "action_stats": result["action_stats"],
            "view_distribution": result["view_distribution"],
            "label_counts": result["label_counts"],
        }
    rpath = OUTPUT_DIR / "scan_report.json"
    with open(rpath, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"Report: {rpath}")
    print("\nDone.")


if __name__ == "__main__":
    main()
