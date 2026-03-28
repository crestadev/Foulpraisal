"""
Evaluation for Foul Detector v7 — R(2+1)D features.

Loads best checkpoint, evaluates on valid and test splits,
prints full metrics and confusion matrix.

Usage:
    cd foul/
    python -m src.eval_v7 --config configs/v7_r2plus1d.yaml
    python -m src.eval_v7 --config configs/v7_r2plus1d.yaml --split test
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from types import SimpleNamespace
from typing import Dict

import numpy as np
import torch

from .config import load_config
from .model_v7 import build_model_v7
from .train_v7 import build_dataloader, _binary_metrics, _compute_roc_auc, _compute_pr_auc
from .utils import get_device, get_logger, seed_everything

logger = get_logger(__name__)


def evaluate_split(model, loader, device, split_name: str) -> Dict:
    model.eval()
    all_logits, all_targets, all_ids = [], [], []

    with torch.no_grad():
        for batch in loader:
            features = batch["features"].to(device, non_blocking=True)
            view_mask = batch["view_mask"].to(device, non_blocking=True)
            logits = model(features, view_mask=view_mask).squeeze(-1)
            all_logits.append(logits.cpu())
            all_targets.append(batch["binary_label"])
            all_ids.extend(batch["sample_id"])

    logits_cat = torch.cat(all_logits)
    targets_cat = torch.cat(all_targets)
    probs = logits_cat.sigmoid()
    preds = (probs >= 0.5).long()

    metrics = _binary_metrics(preds, targets_cat)
    probs_np = probs.numpy()
    targets_np = targets_cat.numpy().astype(float)
    metrics["roc_auc"] = _compute_roc_auc(probs_np, targets_np)
    metrics["pr_auc"] = _compute_pr_auc(probs_np, targets_np)

    total = len(targets_cat)
    n_foul = (targets_cat == 1).sum().item()
    n_nofoul = (targets_cat == 0).sum().item()

    print(f"\n{'='*60}")
    print(f"  {split_name.upper()} EVALUATION  ({total} samples: {n_foul} foul, {n_nofoul} no-foul)")
    print(f"{'='*60}")
    print(f"  Balanced Accuracy : {metrics['balanced_accuracy']:.4f}")
    print(f"  ROC-AUC           : {metrics['roc_auc']:.4f}")
    print(f"  PR-AUC            : {metrics['pr_auc']:.4f}")
    print(f"  F1                : {metrics['f1']:.4f}")
    print(f"  Precision         : {metrics['precision']:.4f}")
    print(f"  Recall (Sens.)    : {metrics['recall']:.4f}")
    print(f"  Specificity       : {metrics['specificity']:.4f}")
    print(f"  Accuracy          : {metrics['accuracy']:.4f}")
    print(f"\n  Confusion Matrix:")
    print(f"                  Predicted")
    print(f"                No-Foul  Foul")
    print(f"  Actual No-Foul  {metrics['tn']:>5}  {metrics['fp']:>5}")
    print(f"  Actual Foul     {metrics['fn']:>5}  {metrics['tp']:>5}")
    print()

    # Trivial baselines
    foul_ratio = n_foul / max(total, 1)
    print(f"  Baselines:")
    print(f"    Always-foul:    bal_acc=0.500  acc={foul_ratio:.3f}")
    print(f"    Always-no-foul: bal_acc=0.500  acc={1-foul_ratio:.3f}")
    print(f"    Random:         bal_acc=0.500  acc=0.500")
    print(f"{'='*60}\n")

    return {
        "split": split_name,
        "samples": total,
        "n_foul": n_foul,
        "n_nofoul": n_nofoul,
        **metrics,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=str, default=None)
    parser.add_argument("--split", type=str, default=None, help="valid, test, or both (default)")
    parser.add_argument("--checkpoint", type=str, default=None)
    args = parser.parse_args()

    config_path = args.config or str(Path(__file__).resolve().parent.parent / "configs" / "v7_r2plus1d.yaml")
    cfg = load_config(config_path)
    seed_everything(cfg.project.seed)
    device = get_device()

    # Load model
    model = build_model_v7(cfg).to(device)
    ckpt_path = args.checkpoint or os.path.join(cfg.paths.checkpoint_dir, "best.pt")
    if not os.path.exists(ckpt_path):
        print(f"Checkpoint not found: {ckpt_path}")
        return

    ckpt = torch.load(ckpt_path, map_location=device, weights_only=False)
    model.load_state_dict(ckpt["model_state_dict"])
    print(f"Loaded checkpoint: {ckpt_path}  (epoch {ckpt.get('epoch', '?')}, best={ckpt.get('best_metric', '?'):.4f})")
    pc = model.count_params()
    print(f"Model: {pc['total']:,} params ({pc['trainable']:,} trainable)")

    splits = [args.split] if args.split else ["valid", "test"]
    results = {}
    for split in splits:
        ds, loader = build_dataloader(cfg, split)
        print(f"\n{split}: {len(ds)} samples")
        res = evaluate_split(model, loader, device, split)
        results[split] = res

    # Save results
    out_path = os.path.join(cfg.project.output_dir, "eval_results.json")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    print(f"Results saved to: {out_path}")


if __name__ == "__main__":
    main()
