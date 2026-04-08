"""
Evaluate jersey number recognition with multi-frame majority voting.

Runs the trained EfficientNet-B0 on the validation split (same split used
during training) and reports per-image and tracklet-level accuracy at
several confidence thresholds.

Usage:
    python scripts/eval_jersey_voting.py
"""

import json
import random
import torch
import torch.nn as nn
import numpy as np
from pathlib import Path
from collections import Counter
from torchvision import transforms, models
from PIL import Image

# ── paths ──────────────────────────────────────────────────────────────
AI_ROOT = Path(__file__).resolve().parent.parent
JERSEY_ROOT = AI_ROOT / "datasets" / "SoccerNet" / "jersey-2023" / "jersey-2023"
TRAIN_IMAGES = JERSEY_ROOT / "train" / "images"
TRAIN_GT = JERSEY_ROOT / "train" / "train_gt.json"
MODEL_PATH = AI_ROOT / "using_models" / "jersey" / "jersey_efficientnet_b0.pth"
RESULTS_DIR = AI_ROOT / "outputs" / "jersey_eval"

# ── config ─────────────────────────────────────────────────────────────
SEED = 42
VAL_RATIO = 0.15
BATCH_SIZE = 64
THRESHOLDS = [0.0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]


def main():
    random.seed(SEED)
    np.random.seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    # Load GT and reproduce train/val split
    with open(TRAIN_GT, "r") as f:
        gt = json.load(f)

    known = {pid: num for pid, num in gt.items() if num != -1}
    pids = sorted(known.keys(), key=int)
    random.shuffle(pids)
    n_val = int(len(pids) * VAL_RATIO)
    val_pids = pids[:n_val]
    print(f"Val players: {len(val_pids)}")

    # Load model
    ckpt = torch.load(MODEL_PATH, map_location=device, weights_only=True)
    input_h, input_w = ckpt.get("input_size", (256, 128))
    num_classes = ckpt.get("num_classes", 100)

    model = models.efficientnet_b0(weights=None)
    in_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(0.4),
        nn.Linear(in_features, num_classes),
    )
    model.load_state_dict(ckpt["model_state_dict"])
    model.to(device).eval()

    print(f"Model: EfficientNet-B0  val_acc(train)={ckpt.get('val_acc', 0):.2%}  "
          f"epoch={ckpt.get('epoch', '?')}  input={input_h}x{input_w}")

    tfm = transforms.Compose([
        transforms.Resize((input_h, input_w)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    # ── Run inference on all val players ───────────────────────────────
    # Collect per-frame predictions for each player
    player_preds = {}  # {pid: [(pred_class, confidence), ...]}
    total_frames = 0
    frame_correct = 0

    print("\nRunning inference on val set ...")
    for i, pid in enumerate(val_pids):
        pdir = TRAIN_IMAGES / str(pid)
        imgs = sorted(pdir.glob("*.jpg"))
        if not imgs:
            continue
        label = known[pid]
        preds = []

        for start in range(0, len(imgs), BATCH_SIZE):
            batch_paths = imgs[start:start + BATCH_SIZE]
            tensors = [tfm(Image.open(p).convert("RGB")) for p in batch_paths]
            batch = torch.stack(tensors).to(device)

            with torch.no_grad():
                logits = model(batch)
                probs = torch.softmax(logits, dim=1)
                confs, pred_classes = probs.max(dim=1)

            for c, p in zip(confs, pred_classes):
                cv = c.item()
                pv = p.item()
                preds.append((pv, cv))
                total_frames += 1
                if pv == label:
                    frame_correct += 1

        player_preds[pid] = preds

        if (i + 1) % 25 == 0:
            print(f"  {i + 1}/{len(val_pids)} players processed")

    frame_acc = frame_correct / total_frames * 100
    print(f"\nPer-frame accuracy: {frame_acc:.2f}% ({frame_correct}/{total_frames})")

    # ── Tracklet-level voting at each threshold ────────────────────────
    print(f"\n{'Threshold':>10}  {'Tracklet Acc':>12}  {'Correct':>8}  {'Total':>6}  {'Avg Votes':>10}")
    print("-" * 55)

    results = []
    for thr in THRESHOLDS:
        correct = 0
        total = 0
        total_votes = 0

        for pid in val_pids:
            if pid not in player_preds:
                continue
            label = known[pid]
            votes = [p for p, c in player_preds[pid] if c >= thr]
            total_votes += len(votes)

            if votes:
                voted = Counter(votes).most_common(1)[0][0]
            else:
                voted = -1

            if voted == label:
                correct += 1
            total += 1

        acc = correct / total * 100
        avg_votes = total_votes / total
        print(f"{thr:10.1f}  {acc:11.2f}%  {correct:8d}  {total:6d}  {avg_votes:10.1f}")
        results.append({
            "threshold": thr, "accuracy": round(acc, 2),
            "correct": correct, "total": total,
            "avg_votes_per_player": round(avg_votes, 1)
        })

    # ── Error analysis ─────────────────────────────────────────────────
    print("\n--- Misclassified Players (threshold=0.0) ---")
    misses = []
    for pid in val_pids:
        if pid not in player_preds:
            continue
        label = known[pid]
        votes = [p for p, c in player_preds[pid]]
        if not votes:
            continue
        counter = Counter(votes)
        voted = counter.most_common(1)[0][0]
        if voted != label:
            vote_pct = counter[voted] / len(votes) * 100
            misses.append((pid, label, voted, vote_pct, len(votes)))

    print(f"{'Player':>8}  {'GT':>4}  {'Pred':>5}  {'Vote%':>6}  {'Frames':>7}")
    for pid, label, voted, pct, nf in misses:
        print(f"{pid:>8}  {label:4d}  {voted:5d}  {pct:5.1f}%  {nf:7d}")

    # ── Save results ───────────────────────────────────────────────────
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = RESULTS_DIR / "voting_eval_results.json"
    summary = {
        "model": "EfficientNet-B0",
        "checkpoint_epoch": ckpt.get("epoch"),
        "per_image_val_acc": round(ckpt.get("val_acc", 0) * 100, 2),
        "per_frame_acc": round(frame_acc, 2),
        "total_val_players": len(val_pids),
        "total_val_frames": total_frames,
        "voting_results": results,
        "misclassified": [
            {"player": pid, "gt": label, "pred": voted,
             "vote_pct": round(pct, 1), "frames": nf}
            for pid, label, voted, pct, nf in misses
        ],
    }

    with open(out_path, "w") as f:
        json.dump(summary, f, indent=2)
    print(f"\nResults saved to: {out_path}")


if __name__ == "__main__":
    main()
