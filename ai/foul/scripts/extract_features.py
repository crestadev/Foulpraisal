"""
Pre-extract CLIP ViT-B/16 frame features for all video clips.

One-time cost that enables fast training.
Saves per-clip features as (T, D) tensors to outputs/features/{split}/action_{id}/{clip}.pt

Usage:
    cd foul/
    python -m scripts.extract_features
    python -m scripts.extract_features --split valid
    python -m scripts.extract_features --split test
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
import timm

try:
    import decord
    try:
        decord.bridge.set_bridge("native")
    except Exception:
        pass
    _HAS_DECORD = True
except ImportError:
    _HAS_DECORD = False

# Paths
FOUL_ROOT = Path(__file__).resolve().parent.parent
DATASET_DIR = FOUL_ROOT / "datasets"
FEATURES_DIR = FOUL_ROOT / "outputs" / "features"
MANIFESTS_DIR = FOUL_ROOT / "outputs" / "manifests"

# Frame extraction settings
CLIP_LEN = 16
IMAGE_SIZE = 224
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def load_blacklist() -> set:
    bl_path = MANIFESTS_DIR / "blacklist.json"
    if not bl_path.exists():
        return set()
    with open(bl_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return {(e["split"], e["action_id"], e["clip"]) for e in data.get("bad_clips", [])}


def sample_uniform(total: int, clip_len: int) -> np.ndarray:
    if total <= clip_len:
        idx = np.arange(total)
        return np.concatenate([idx, np.full(clip_len - total, total - 1, dtype=np.int64)])
    return np.round(np.linspace(0, total - 1, num=clip_len)).astype(np.int64)


def decode_video(path: str, indices: np.ndarray) -> np.ndarray:
    """Decode specific frames → (T, H, W, C) uint8 RGB."""
    if _HAS_DECORD:
        try:
            vr = decord.VideoReader(path, num_threads=1)
            return vr.get_batch(indices).asnumpy()
        except Exception:
            pass
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open: {path}")
    frames = {}
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    idx_set = set(indices.tolist())
    for i in range(total):
        ret, frame = cap.read()
        if not ret:
            break
        if i in idx_set:
            frames[i] = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    cap.release()
    result = [frames.get(int(idx), list(frames.values())[-1]) for idx in indices]
    return np.stack(result, axis=0)


def preprocess_frames(frames: np.ndarray) -> torch.Tensor:
    """(T, H, W, C) uint8 → (T, 3, 224, 224) float32 normalized."""
    T = frames.shape[0]
    out = np.empty((T, IMAGE_SIZE, IMAGE_SIZE, 3), dtype=np.uint8)
    for i in range(T):
        out[i] = cv2.resize(frames[i], (IMAGE_SIZE, IMAGE_SIZE), interpolation=cv2.INTER_LINEAR)
    tensor = torch.from_numpy(out).permute(0, 3, 1, 2).float() / 255.0
    mean = torch.tensor(MEAN).view(1, 3, 1, 1)
    std = torch.tensor(STD).view(1, 3, 1, 1)
    return (tensor - mean) / std


def get_frame_count(path: str) -> int:
    if _HAS_DECORD:
        try:
            vr = decord.VideoReader(path, num_threads=1)
            n = len(vr)
            del vr
            return n
        except Exception:
            pass
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        return 0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    return n


def extract_split(split: str, model: torch.nn.Module, device: torch.device, batch_size: int = 32):
    split_dir = DATASET_DIR / split
    ann_path = split_dir / "annotations.json"
    if not ann_path.exists():
        print(f"  [SKIP] No annotations for {split}")
        return

    with open(ann_path, "r", encoding="utf-8") as f:
        annotations = json.load(f)

    blacklist = load_blacklist()
    actions = annotations.get("Actions", {})
    out_dir = FEATURES_DIR / split
    os.makedirs(out_dir, exist_ok=True)

    total_clips = 0
    skipped = 0
    already_done = 0
    t0 = time.time()

    for action_id, ann in actions.items():
        action_out = out_dir / f"action_{action_id}"
        clips_meta = ann.get("Clips", [])

        for cm in clips_meta:
            clip_name = cm["Url"].split("/")[-1]
            clip_path = split_dir / f"action_{action_id}" / f"{clip_name}.mp4"

            if not clip_path.exists():
                skipped += 1
                continue
            if (split, str(action_id), clip_name) in blacklist:
                skipped += 1
                continue

            feat_path = action_out / f"{clip_name}.pt"
            if feat_path.exists():
                already_done += 1
                total_clips += 1
                continue

            # Decode and extract
            try:
                frame_count = get_frame_count(str(clip_path))
                if frame_count <= 0:
                    skipped += 1
                    continue
                indices = sample_uniform(frame_count, CLIP_LEN)
                raw_frames = decode_video(str(clip_path), indices)
                frames_tensor = preprocess_frames(raw_frames)  # (T, 3, 224, 224)

                # Extract features in batches (T frames at once is fine for ViT)
                os.makedirs(action_out, exist_ok=True)
                with torch.no_grad(), torch.autocast(device_type=device.type):
                    features = model(frames_tensor.to(device))  # (T, D)
                torch.save(features.cpu().half(), feat_path)  # save as fp16 to save space
                total_clips += 1

            except Exception as e:
                print(f"  [ERR] {clip_path}: {e}")
                skipped += 1

        # Progress every 100 actions
        if int(action_id) % 100 == 0:
            elapsed = time.time() - t0
            print(f"  {split} action {action_id}: {total_clips} clips done, {elapsed:.0f}s")

    elapsed = time.time() - t0
    print(f"  {split}: {total_clips} clips extracted ({already_done} cached, {skipped} skipped) in {elapsed:.1f}s")


def main():
    parser = argparse.ArgumentParser(description="Extract CLIP ViT features for MVFouls")
    parser.add_argument("--split", type=str, default=None, help="Single split to process (train/valid/test). Default: all.")
    parser.add_argument("--batch-size", type=int, default=32, help="Frames per GPU batch")
    parser.add_argument("--backbone", type=str, default="vit_base_patch16_clip_224")
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    print(f"Loading backbone: {args.backbone}")
    model = timm.create_model(args.backbone, pretrained=True, num_classes=0)
    model = model.to(device).eval()
    for p in model.parameters():
        p.requires_grad = False
    print(f"Backbone loaded: {sum(p.numel() for p in model.parameters()):,} params")

    splits = [args.split] if args.split else ["train", "valid", "test"]
    for split in splits:
        print(f"\nExtracting features for: {split}")
        extract_split(split, model, device, args.batch_size)

    print("\nDone! Features saved to:", FEATURES_DIR)


if __name__ == "__main__":
    main()
