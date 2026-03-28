"""
Multi-seed repeatability experiment for V7b.

Trains V7b with 3 different seeds, evaluates each on valid+test,
then aggregates results with mean/std.

Usage:
    cd foul/
    python -m scripts.seed_experiment
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Dict, List

import numpy as np
import torch

# Ensure foul/ root is on path
FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.config import load_config
from src.model_v7 import build_model_v7
from src.train_v7 import train, build_dataloader, _binary_metrics, _compute_roc_auc, _compute_pr_auc
from src.utils import get_device, get_logger, seed_everything

logger = get_logger(__name__)

SEEDS = [42, 123, 3407]
CONFIG_PATH = str(FOUL_ROOT / "configs" / "v7b_attn.yaml")


def evaluate_checkpoint(cfg: SimpleNamespace, ckpt_path: str, device: torch.device) -> Dict:
    """Evaluate a checkpoint on valid and test, return full metrics."""
    model = build_model_v7(cfg).to(device)
    ckpt = torch.load(ckpt_path, map_location=device, weights_only=False)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    results = {"epoch": ckpt.get("epoch", -1)}

    for split in ["valid", "test"]:
        ds, loader = build_dataloader(cfg, split)
        all_logits, all_targets = [], []
        with torch.no_grad():
            for batch in loader:
                features = batch["features"].to(device, non_blocking=True)
                view_mask = batch["view_mask"].to(device, non_blocking=True)
                logits = model(features, view_mask=view_mask).squeeze(-1)
                all_logits.append(logits.cpu())
                all_targets.append(batch["binary_label"])

        logits_cat = torch.cat(all_logits)
        targets_cat = torch.cat(all_targets)
        probs = logits_cat.sigmoid()
        probs_np = probs.numpy()
        targets_np = targets_cat.numpy().astype(float)

        # Threshold-free metrics
        roc_auc = _compute_roc_auc(probs_np, targets_np)
        pr_auc = _compute_pr_auc(probs_np, targets_np)

        # Threshold-dependent at t=0.50
        preds_50 = (probs >= 0.5).long()
        m50 = _binary_metrics(preds_50, targets_cat)

        # Best threshold on validation (only used to report; test uses t=0.50)
        if split == "valid":
            best_t, best_bal = 0.5, m50["balanced_accuracy"]
            for t in np.arange(0.05, 0.96, 0.01):
                preds_t = torch.tensor((probs_np >= t).astype(int))
                mt = _binary_metrics(preds_t, targets_cat)
                if mt["balanced_accuracy"] > best_bal:
                    best_bal = mt["balanced_accuracy"]
                    best_t = round(float(t), 2)
            results["val_best_threshold"] = best_t
            results["val_bal_at_best_t"] = best_bal

        results[split] = {
            "balanced_accuracy": m50["balanced_accuracy"],
            "roc_auc": roc_auc,
            "pr_auc": pr_auc,
            "f1": m50["f1"],
            "precision": m50["precision"],
            "recall": m50["recall"],
            "specificity": m50["specificity"],
            "accuracy": m50["accuracy"],
            "tp": m50["tp"],
            "tn": m50["tn"],
            "fp": m50["fp"],
            "fn": m50["fn"],
            "threshold": 0.5,
        }

    return results


def run_seed(seed: int, device: torch.device) -> Dict:
    """Train V7b with given seed, evaluate, return results."""
    logger.info("=" * 60)
    logger.info("SEED %d — Starting training", seed)
    logger.info("=" * 60)

    cfg = load_config(CONFIG_PATH, overrides={"project": {"seed": seed}})

    # Redirect outputs to seed-specific dirs
    seed_tag = f"seed_{seed}"
    cfg.paths.checkpoint_dir = str(FOUL_ROOT / "outputs_v7" / "seed_runs" / seed_tag / "checkpoints")
    cfg.paths.tensorboard_dir = str(FOUL_ROOT / "logs_v7" / "seed_runs" / seed_tag)
    cfg.project.output_dir = str(FOUL_ROOT / "outputs_v7" / "seed_runs" / seed_tag)
    cfg.project.log_dir = str(FOUL_ROOT / "logs_v7" / "seed_runs" / seed_tag)
    os.makedirs(cfg.paths.checkpoint_dir, exist_ok=True)
    os.makedirs(cfg.paths.tensorboard_dir, exist_ok=True)
    os.makedirs(cfg.project.output_dir, exist_ok=True)

    # Train
    train(cfg)

    # Evaluate
    ckpt_path = os.path.join(cfg.paths.checkpoint_dir, "best.pt")
    if not os.path.exists(ckpt_path):
        logger.error("No best.pt for seed %d", seed)
        return {"seed": seed, "error": "no checkpoint"}

    seed_everything(seed)
    results = evaluate_checkpoint(cfg, ckpt_path, device)
    results["seed"] = seed

    # Save per-seed results
    res_path = os.path.join(cfg.project.output_dir, "eval_results.json")
    with open(res_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    logger.info("SEED %d — val_bal=%.4f  val_auc=%.4f  test_bal=%.4f  test_auc=%.4f  (epoch %d)",
                seed,
                results["valid"]["balanced_accuracy"],
                results["valid"]["roc_auc"],
                results["test"]["balanced_accuracy"],
                results["test"]["roc_auc"],
                results["epoch"])

    return results


def main():
    device = get_device()
    all_results: List[Dict] = []

    for seed in SEEDS:
        res = run_seed(seed, device)
        all_results.append(res)

    # Aggregate
    print("\n" + "=" * 70)
    print("  MULTI-SEED REPEATABILITY RESULTS (V7b)")
    print("=" * 70)

    header = f"{'Seed':>6} {'Epoch':>5} {'Val BalAcc':>10} {'Val AUC':>9} {'Test BalAcc':>11} {'Test AUC':>9} {'Val BestT':>9}"
    print(header)
    print("-" * len(header))

    val_bals, val_aucs, test_bals, test_aucs = [], [], [], []
    for r in all_results:
        if "error" in r:
            print(f"  {r['seed']:>4}  ERROR: {r['error']}")
            continue
        vb = r["valid"]["balanced_accuracy"]
        va = r["valid"]["roc_auc"]
        tb = r["test"]["balanced_accuracy"]
        ta = r["test"]["roc_auc"]
        bt = r.get("val_best_threshold", 0.5)
        ep = r["epoch"]
        print(f"  {r['seed']:>4} {ep:>5} {vb:>10.4f} {va:>9.4f} {tb:>11.4f} {ta:>9.4f} {bt:>9.2f}")
        val_bals.append(vb)
        val_aucs.append(va)
        test_bals.append(tb)
        test_aucs.append(ta)

    print("-" * len(header))
    if val_bals:
        print(f"  {'Mean':>4} {'':>5} {np.mean(val_bals):>10.4f} {np.mean(val_aucs):>9.4f} {np.mean(test_bals):>11.4f} {np.mean(test_aucs):>9.4f}")
        print(f"  {'Std':>4} {'':>5} {np.std(val_bals):>10.4f} {np.std(val_aucs):>9.4f} {np.std(test_bals):>11.4f} {np.std(test_aucs):>9.4f}")
    print("=" * 70)

    # Print confusion matrices
    for r in all_results:
        if "error" in r:
            continue
        for split in ["valid", "test"]:
            s = r[split]
            print(f"\nSeed {r['seed']} — {split.upper()} confusion (t=0.50):")
            print(f"  TP={s['tp']} TN={s['tn']} FP={s['fp']} FN={s['fn']}")

    # Save aggregate
    agg = {
        "seeds": SEEDS,
        "per_seed": all_results,
        "aggregate": {
            "val_balanced_accuracy": {"mean": float(np.mean(val_bals)), "std": float(np.std(val_bals))},
            "val_roc_auc": {"mean": float(np.mean(val_aucs)), "std": float(np.std(val_aucs))},
            "test_balanced_accuracy": {"mean": float(np.mean(test_bals)), "std": float(np.std(test_bals))},
            "test_roc_auc": {"mean": float(np.mean(test_aucs)), "std": float(np.std(test_aucs))},
        } if val_bals else {},
    }
    agg_path = str(FOUL_ROOT / "outputs_v7" / "seed_runs" / "aggregate_results.json")
    os.makedirs(os.path.dirname(agg_path), exist_ok=True)
    with open(agg_path, "w", encoding="utf-8") as f:
        json.dump(agg, f, indent=2)
    print(f"\nAggregate results saved to: {agg_path}")


if __name__ == "__main__":
    main()
