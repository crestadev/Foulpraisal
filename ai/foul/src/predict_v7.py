"""
Inference for Foul Detector v7 — R(2+1)D-18 + lightweight head.

Takes one or more raw video clips (different camera views of the same action),
extracts R(2+1)D features on-the-fly, runs the classifier, returns foul prediction.

Usage:
    cd foul/
    python -m src.predict_v7 --video clip1.mp4
    python -m src.predict_v7 --video clip1.mp4 clip2.mp4 --threshold 0.5
    python -m src.predict_v7 --video clip1.mp4 --checkpoint outputs_v7/checkpoints/best.pt
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Dict, List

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

from .config import load_config
from .model_v7 import build_model_v7
from .utils import get_device

MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]
_MAX_FRAMES = 100_000  # sanity cap — any larger frame count indicates corrupt metadata


def _sample_uniform(total: int, clip_len: int) -> np.ndarray:
    if total <= clip_len:
        idx = np.arange(total)
        pad = np.full(clip_len - total, total - 1, dtype=np.int64)
        return np.concatenate([idx, pad])
    return np.round(np.linspace(0, total - 1, num=clip_len)).astype(np.int64)


def _load_clip(path: str, clip_len: int = 16, image_size: int = 224) -> torch.Tensor:
    """Load video clip → (3, T, H, W) float32 normalised tensor."""
    total = None
    frames = None

    if _HAS_DECORD:
        try:
            vr = decord.VideoReader(path, num_threads=1)
            total = len(vr)
            if total <= 0 or total > _MAX_FRAMES:
                raise ValueError(f"Corrupt frame count from decord: {total}")
            indices = _sample_uniform(total, clip_len)
            frames = vr.get_batch(indices).asnumpy()
            del vr
        except Exception:
            total = None

    if total is None:
        cap = cv2.VideoCapture(path)
        if not cap.isOpened():
            raise RuntimeError(f"Cannot open video: {path}")
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

        if total <= 0 or total > _MAX_FRAMES:
            # Frame count unreliable (common for WebM/VP9).
            # Scan all frames manually then sample afterwards.
            all_frames = []
            while True:
                ret, frame = cap.read()
                if not ret:
                    break
                all_frames.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                if len(all_frames) > _MAX_FRAMES:
                    break
            cap.release()
            if not all_frames:
                raise RuntimeError(
                    f"Corrupt or unreadable video ({total} frames reported, "
                    f"0 decoded): {path}"
                )
            total = len(all_frames)
            indices = _sample_uniform(total, clip_len)
            frames = np.stack([all_frames[int(idx)] for idx in indices])
        else:
            indices = _sample_uniform(total, clip_len)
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
                raise RuntimeError(f"No frames decoded: {path}")
            frames = np.stack([frame_dict.get(int(idx), list(frame_dict.values())[-1]) for idx in indices])

    # Resize
    T = frames.shape[0]
    resized = np.empty((T, image_size, image_size, 3), dtype=np.uint8)
    for i in range(T):
        resized[i] = cv2.resize(frames[i], (image_size, image_size), interpolation=cv2.INTER_LINEAR)

    # To tensor: (3, T, H, W)
    t = torch.from_numpy(resized).permute(3, 0, 1, 2).float() / 255.0
    mean = torch.tensor(MEAN).view(3, 1, 1, 1)
    std = torch.tensor(STD).view(3, 1, 1, 1)
    return (t - mean) / std


def predict(
    video_paths: List[str],
    checkpoint_path: str,
    config_path: str | None = None,
    threshold: float = 0.5,
) -> Dict:
    """
    Run foul prediction on one action (multiple camera views).

    Args:
        video_paths: list of clip paths (one per camera view)
        checkpoint_path: path to best.pt
        config_path: optional yaml config path
        threshold: classification threshold

    Returns:
        dict with prediction, probability, view count
    """
    device = get_device()
    config_path = config_path or str(Path(__file__).resolve().parent.parent / "configs" / "v7b_attn.yaml")
    cfg = load_config(config_path)

    # Load backbone
    backbone = r2plus1d_18(weights=R2Plus1D_18_Weights.KINETICS400_V1)
    backbone.fc = nn.Identity()
    backbone.eval().to(device)
    for p in backbone.parameters():
        p.requires_grad = False

    # Load classifier
    model = build_model_v7(cfg).to(device)
    ckpt = torch.load(checkpoint_path, map_location=device, weights_only=False)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    num_views = cfg.dataset.num_views
    clip_len = cfg.dataset.clip_len
    image_size = cfg.dataset.image_size

    # Extract features for each view
    view_features = []
    for vp in video_paths[:num_views]:
        try:
            clip_tensor = _load_clip(vp, clip_len, image_size).unsqueeze(0).to(device)
        except RuntimeError as e:
            return {"prediction": "error", "error": str(e), "probability": None, "threshold": threshold, "num_views": 0}
        with torch.no_grad():
            feat = backbone(clip_tensor).squeeze(0)  # (512,)
        view_features.append(feat)

    # Pad views
    while len(view_features) < num_views:
        view_features.append(torch.zeros(cfg.model.backbone_feature_dim, device=device))

    view_mask_list = [True] * min(len(video_paths), num_views) + [False] * (num_views - min(len(video_paths), num_views))
    features = torch.stack(view_features).unsqueeze(0)  # (1, V, D)
    view_mask = torch.tensor([view_mask_list], dtype=torch.bool, device=device)

    with torch.no_grad():
        logit = model(features, view_mask=view_mask).squeeze()
    prob = torch.sigmoid(logit).item()

    return {
        "prediction": "foul" if prob >= threshold else "no_foul",
        "probability": round(prob, 4),
        "logit": round(logit.item(), 4),
        "threshold": threshold,
        "num_views": min(len(video_paths), num_views),
    }


def main():
    parser = argparse.ArgumentParser(description="Foul prediction (V7)")
    parser.add_argument("--video", type=str, nargs="+", required=True, help="Video clip paths (multiple = multi-view)")
    parser.add_argument("--checkpoint", type=str, default=None)
    parser.add_argument("--config", type=str, default=None)
    parser.add_argument("--threshold", type=float, default=0.5)
    args = parser.parse_args()

    ckpt = args.checkpoint or str(Path(__file__).resolve().parent.parent / "outputs_v7" / "checkpoints" / "best.pt")
    result = predict(args.video, ckpt, args.config, args.threshold)

    if result.get("error"):
        print(f"ERROR: {result['error']}")
        return

    print(f"Prediction:  {result['prediction']}")
    print(f"Probability: {result['probability']:.4f}")
    print(f"Logit:       {result['logit']:.4f}")
    print(f"Views used:  {result['num_views']}")
    print(f"Threshold:   {result['threshold']}")


if __name__ == "__main__":
    main()
