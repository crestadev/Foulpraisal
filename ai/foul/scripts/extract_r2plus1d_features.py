"""
Extract clip-level features using frozen R(2+1)D-18 (Kinetics-400).

Produces one 512-dim feature vector per clip. Saves to:
    outputs_v7/features/{split}/action_{id}/clip_{j}.pt

Usage:
    cd foul/
    python -m scripts.extract_r2plus1d_features
    python -m scripts.extract_r2plus1d_features --split valid
    python -m scripts.extract_r2plus1d_features --split test
    python -m scripts.extract_r2plus1d_features --batch-size 16
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn

try:
    import decord
    try:
        decord.bridge.set_bridge("native")
    except Exception:
        pass
    _HAS_DECORD = True
except ImportError:
    _HAS_DECORD = False

from torchvision.models.video import r2plus1d_18, R2Plus1D_18_Weights

# Resolve paths relative to ai/foul/
FOUL_ROOT = Path(__file__).resolve().parent.parent
DATASET_DIR = FOUL_ROOT / "datasets"
FEATURES_DIR = FOUL_ROOT / "outputs_v7" / "features"
BLACKLIST_PATH = FOUL_ROOT / "outputs" / "manifests" / "blacklist.json"

MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


def load_blacklist() -> set:
    bl = set()
    if BLACKLIST_PATH.exists():
        with open(BLACKLIST_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        for entry in data.get("bad_clips", []):
            bl.add((entry.get("split", ""), entry.get("action_id", ""), entry.get("clip", "")))
    return bl


def sample_uniform(total: int, clip_len: int) -> np.ndarray:
    if total <= clip_len:
        idx = np.arange(total)
        pad = np.full(clip_len - total, total - 1, dtype=np.int64)
        return np.concatenate([idx, pad])
    return np.round(np.linspace(0, total - 1, num=clip_len)).astype(np.int64)


def decode_video(path: str, clip_len: int = 16, image_size: int = 224) -> np.ndarray | None:
    """Decode & sample frames. Returns (T, H, W, 3) uint8 or None on failure."""
    total = None
    if _HAS_DECORD:
        try:
            vr = decord.VideoReader(path, num_threads=1)
            total = len(vr)
            indices = sample_uniform(total, clip_len)
            frames = vr.get_batch(indices).asnumpy()
            del vr
        except Exception:
            total = None

    if total is None:
        cap = cv2.VideoCapture(path)
        if not cap.isOpened():
            return None
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        if total <= 0:
            cap.release()
            return None
        indices = sample_uniform(total, clip_len)
        idx_set = set(indices.tolist())
        frame_dict = {}
        for i in range(total):
            ret, frame = cap.read()
            if not ret:
                break
            if i in idx_set:
                frame_dict[i] = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        cap.release()
        if not frame_dict:
            return None
        frames = []
        for idx in indices:
            frames.append(frame_dict.get(int(idx), list(frame_dict.values())[-1]))
        frames = np.stack(frames)

    # Resize to image_size
    T = frames.shape[0]
    resized = np.empty((T, image_size, image_size, 3), dtype=np.uint8)
    for i in range(T):
        resized[i] = cv2.resize(frames[i], (image_size, image_size), interpolation=cv2.INTER_LINEAR)
    return resized


def frames_to_tensor(frames: np.ndarray) -> torch.Tensor:
    """(T, H, W, 3) uint8 → (3, T, H, W) float32 normalised for R(2+1)D."""
    # R(2+1)D expects (C, T, H, W)
    t = torch.from_numpy(frames).permute(3, 0, 1, 2).float() / 255.0
    mean = torch.tensor(MEAN, dtype=torch.float32).view(3, 1, 1, 1)
    std = torch.tensor(STD, dtype=torch.float32).view(3, 1, 1, 1)
    return (t - mean) / std


def build_backbone(device: torch.device) -> nn.Module:
    print("Loading R(2+1)D-18 (Kinetics-400 pretrained)...")
    model = r2plus1d_18(weights=R2Plus1D_18_Weights.KINETICS400_V1)
    model.fc = nn.Identity()  # Remove classification head → 512-dim features
    model.eval()
    model.to(device)
    for p in model.parameters():
        p.requires_grad = False
    return model


def extract_split(model: nn.Module, device: torch.device, split: str,
                  blacklist: set, clip_len: int, image_size: int, batch_size: int):
    split_dir = DATASET_DIR / split
    ann_path = split_dir / "annotations.json"
    if not ann_path.exists():
        print(f"  Annotations not found: {ann_path}")
        return

    with open(ann_path, "r", encoding="utf-8") as f:
        annotations = json.load(f)

    actions = annotations.get("Actions", {})
    out_dir = FEATURES_DIR / split
    os.makedirs(out_dir, exist_ok=True)

    # Collect all clips to process
    clips_to_process = []
    for action_id, ann in actions.items():
        clips_meta = ann.get("Clips", [])
        for cm in clips_meta:
            clip_name = cm["Url"].split("/")[-1]
            clip_path = split_dir / f"action_{action_id}" / f"{clip_name}.mp4"
            if not clip_path.exists():
                continue
            if (split, str(action_id), clip_name) in blacklist:
                continue
            save_path = out_dir / f"action_{action_id}" / f"{clip_name}.pt"
            if save_path.exists():
                continue  # Skip already extracted
            clips_to_process.append({
                "action_id": action_id,
                "clip_name": clip_name,
                "clip_path": str(clip_path),
                "save_path": save_path,
            })

    if not clips_to_process:
        print(f"  {split}: all features already extracted, skipping.")
        return

    print(f"  {split}: extracting {len(clips_to_process)} clips...", flush=True)
    t0 = time.time()
    done = 0
    failed = 0

    from concurrent.futures import ThreadPoolExecutor

    def _decode_one(info):
        frames = decode_video(info["clip_path"], clip_len, image_size)
        return frames

    # Process in batches with threaded video decoding
    for i in range(0, len(clips_to_process), batch_size):
        batch_info = clips_to_process[i : i + batch_size]

        # Decode videos in parallel (I/O bound)
        with ThreadPoolExecutor(max_workers=min(8, len(batch_info))) as pool:
            decoded = list(pool.map(_decode_one, batch_info))

        tensors = []
        valid_indices = []
        for j, frames in enumerate(decoded):
            if frames is None:
                failed += 1
                continue
            tensors.append(frames_to_tensor(frames))
            valid_indices.append(j)

        if not tensors:
            continue

        batch_tensor = torch.stack(tensors).to(device)  # (N, 3, T, H, W)
        with torch.no_grad(), torch.amp.autocast("cuda"):
            features = model(batch_tensor)  # (N, 512)
        features = features.cpu()

        for k, j in enumerate(valid_indices):
            info = batch_info[j]
            os.makedirs(info["save_path"].parent, exist_ok=True)
            torch.save(features[k], info["save_path"])
            done += 1

        if (i // batch_size + 1) % 10 == 0:
            elapsed = time.time() - t0
            rate = done / elapsed if elapsed > 0 else 0
            print(f"    {done}/{len(clips_to_process)} clips  ({rate:.1f} clips/s)", flush=True)

    elapsed = time.time() - t0
    print(f"  {split}: done — {done} extracted, {failed} failed, {elapsed:.1f}s")


def main():
    parser = argparse.ArgumentParser(description="Extract R(2+1)D-18 features")
    parser.add_argument("--split", type=str, default=None, help="Single split (train/valid/test) or all")
    parser.add_argument("--clip-len", type=int, default=16)
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--batch-size", type=int, default=16)
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    blacklist = load_blacklist()
    print(f"Blacklist: {len(blacklist)} clips")

    model = build_backbone(device)

    splits = [args.split] if args.split else ["train", "valid", "test"]
    for split in splits:
        extract_split(model, device, split, blacklist, args.clip_len, args.image_size, args.batch_size)

    print("\nDone! Features saved to:", FEATURES_DIR)


if __name__ == "__main__":
    main()
