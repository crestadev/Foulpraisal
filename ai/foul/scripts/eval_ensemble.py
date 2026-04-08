"""Evaluate seed-ensemble on the validation set."""
import torch
import numpy as np
from pathlib import Path
from src.config import load_config
from src.model_v7 import build_model_v7
from src.train_v7 import build_dataloader, _binary_metrics, _compute_roc_auc, _compute_pr_auc


def main():
    cfg = load_config("configs/v7c_enhanced.yaml")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    _models_dir = str(Path(__file__).resolve().parent.parent.parent / "using_models" / "foul")
    ckpt_paths = [
        f"{_models_dir}/v7c_best.pt",                             # seed 42 (primary)
        f"{_models_dir}/ensemble/seed_123_best.pt",
        f"{_models_dir}/ensemble/seed_3407_best.pt",
        f"{_models_dir}/ensemble/seed_7_best.pt",
    ]

    models = []
    for p in ckpt_paths:
        m = build_model_v7(cfg).to(device)
        ckpt = torch.load(p, map_location=device, weights_only=False)
        m.load_state_dict(ckpt["model_state_dict"])
        m.eval()
        models.append(m)
        print(f"Loaded {p}  (epoch {ckpt['epoch']}, bal_acc={ckpt['best_metric']:.4f})")

    _, val_loader = build_dataloader(cfg, "valid")

    all_logits = [[] for _ in models]
    all_targets = []

    with torch.no_grad():
        for batch in val_loader:
            features = batch["features"].to(device)
            view_mask = batch["view_mask"].to(device)
            all_targets.append(batch["binary_label"])
            for i, m in enumerate(models):
                logits = m(features, view_mask=view_mask).squeeze(-1)
                all_logits[i].append(logits.cpu())

    targets = torch.cat(all_targets)
    targets_np = targets.numpy().astype(float)

    # Individual model results
    probs_per_model = [torch.cat(l).sigmoid() for l in all_logits]
    print("\n=== Individual models ===")
    for i, probs in enumerate(probs_per_model):
        preds = (probs >= 0.5).long()
        m = _binary_metrics(preds, targets)
        m["roc_auc"] = _compute_roc_auc(probs.numpy(), targets_np)
        print(f"  Model {i}: bal_acc={m['balanced_accuracy']:.4f}  auc={m['roc_auc']:.4f}  f1={m['f1']:.4f}")

    # Ensemble: average probabilities
    ensemble_probs = torch.stack(probs_per_model).mean(dim=0)
    ensemble_preds = (ensemble_probs >= 0.5).long()

    metrics = _binary_metrics(ensemble_preds, targets)
    probs_np = ensemble_probs.numpy()
    metrics["roc_auc"] = _compute_roc_auc(probs_np, targets_np)
    metrics["pr_auc"] = _compute_pr_auc(probs_np, targets_np)

    print("\n=== ENSEMBLE (4 models) ===")
    print(f"  Balanced Accuracy: {metrics['balanced_accuracy']:.4f}")
    print(f"  ROC-AUC:           {metrics['roc_auc']:.4f}")
    print(f"  PR-AUC:            {metrics['pr_auc']:.4f}")
    print(f"  F1:                {metrics['f1']:.4f}")
    print(f"  Recall:            {metrics['recall']:.4f}")
    print(f"  Specificity:       {metrics['specificity']:.4f}")
    print(f"  TP={metrics['tp']} TN={metrics['tn']} FP={metrics['fp']} FN={metrics['fn']}")


if __name__ == "__main__":
    main()
