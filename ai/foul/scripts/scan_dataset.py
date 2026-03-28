"""
Scan all clips in the MVFouls dataset, identify corrupt/unreadable ones,
and produce manifests (JSON) for each split.

Usage
-----
    cd foul/
    python scripts/scan_dataset.py

Outputs:  outputs/manifests/{split}_manifest.json
          outputs/manifests/blacklist.json
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

# Allow running from foul/ root
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import cv2

try:
    import decord
    _HAS_DECORD = True
except ImportError:
    _HAS_DECORD = False


def check_clip(path: str) -> dict:
    """Try to open a clip and read at least one frame.

    Returns a dict with status info.
    """
    result = {"path": path, "ok": False, "frames": 0, "error": None}

    # Try decord first
    if _HAS_DECORD:
        try:
            vr = decord.VideoReader(path, num_threads=1)
            n = len(vr)
            if n > 0:
                _ = vr[0]  # read first frame as sanity check
                result["ok"] = True
                result["frames"] = n
                return result
            else:
                result["error"] = "decord: 0 frames"
        except Exception as e:
            result["error"] = f"decord: {e}"

    # OpenCV fallback
    try:
        cap = cv2.VideoCapture(path)
        if not cap.isOpened():
            result["error"] = (result.get("error", "") + " | opencv: cannot open").strip(" |")
            return result
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        ret, frame = cap.read()
        cap.release()
        if ret and frame is not None:
            result["ok"] = True
            result["frames"] = max(n, 1)
        else:
            result["error"] = (result.get("error", "") + " | opencv: cannot read frame").strip(" |")
    except Exception as e:
        result["error"] = (result.get("error", "") + f" | opencv: {e}").strip(" |")

    return result


def scan_split(dataset_dir: str, split: str) -> dict:
    """Scan all clips in a split directory.

    Returns {"good": [...], "bad": [...], "stats": {...}}
    """
    split_dir = Path(dataset_dir) / split
    ann_path = split_dir / "annotations.json"

    if not ann_path.exists():
        print(f"  [SKIP] No annotations at {ann_path}")
        return {"good": [], "bad": [], "stats": {}}

    with open(ann_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    actions = data.get("Actions", {})
    good = []
    bad = []
    total_clips = 0

    for action_id, ann in actions.items():
        action_folder = split_dir / f"action_{action_id}"
        clips_meta = ann.get("Clips", [])

        for cm in clips_meta:
            clip_name = cm["Url"].split("/")[-1]
            clip_path = action_folder / f"{clip_name}.mp4"
            total_clips += 1

            if not clip_path.exists():
                bad.append({
                    "action_id": str(action_id),
                    "clip": clip_name,
                    "path": str(clip_path),
                    "error": "file not found",
                })
                continue

            result = check_clip(str(clip_path))
            entry = {
                "action_id": str(action_id),
                "clip": clip_name,
                "path": str(clip_path),
                "frames": result["frames"],
            }

            if result["ok"]:
                good.append(entry)
            else:
                entry["error"] = result["error"]
                bad.append(entry)

    stats = {
        "split": split,
        "total_actions": len(actions),
        "total_clips": total_clips,
        "good_clips": len(good),
        "bad_clips": len(bad),
    }

    return {"good": good, "bad": bad, "stats": stats}


def main():
    foul_root = Path(__file__).resolve().parent.parent
    dataset_dir = foul_root / "datasets"
    output_dir = foul_root / "outputs" / "manifests"
    os.makedirs(output_dir, exist_ok=True)

    all_bad = []

    for split in ["train", "valid", "test"]:
        print(f"\nScanning {split}...")
        t0 = time.time()
        result = scan_split(str(dataset_dir), split)
        elapsed = time.time() - t0

        stats = result["stats"]
        print(f"  {stats.get('total_actions', 0)} actions, "
              f"{stats.get('total_clips', 0)} clips, "
              f"{stats.get('good_clips', 0)} good, "
              f"{stats.get('bad_clips', 0)} bad  "
              f"[{elapsed:.1f}s]")

        # Save manifest
        manifest_path = output_dir / f"{split}_manifest.json"
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2)
        print(f"  Saved: {manifest_path}")

        # Collect bad clips
        for b in result["bad"]:
            b["split"] = split
            all_bad.append(b)

        # Print bad clips
        if result["bad"]:
            print(f"  Bad clips:")
            for b in result["bad"]:
                print(f"    action_{b['action_id']}/{b['clip']}: {b.get('error', 'unknown')}")

    # Save blacklist
    blacklist_path = output_dir / "blacklist.json"
    with open(blacklist_path, "w", encoding="utf-8") as f:
        json.dump({"bad_clips": all_bad, "total_bad": len(all_bad)}, f, indent=2)
    print(f"\nBlacklist saved: {blacklist_path} ({len(all_bad)} bad clips)")


if __name__ == "__main__":
    main()
