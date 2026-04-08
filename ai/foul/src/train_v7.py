"""
Training loop for Foul Detector v7 — R(2+1)D-18 clip features + lightweight head.

Usage:
    cd foul/
    python -m src.train_v7 --config configs/v7_r2plus1d.yaml
    python -m src.train_v7 --config configs/v7_r2plus1d.yaml --debug
"""

from __future__ import annotations

import argparse
import json
import logging
import math
import os
import time
from collections import Counter
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset, WeightedRandomSampler
from torch.utils.tensorboard import SummaryWriter

from .config import load_config, config_to_dict
from .labels import get_labels
from .model_v7 import build_model_v7
from .utils import get_device, get_logger, seed_everything

logger = get_logger(__name__)


# ── loss ───────────────────────────────────────────────────────────────

class SigmoidFocalLoss(nn.Module):
    def __init__(self, alpha: float = 0.25, gamma: float = 2.0, label_smoothing: float = 0.0):
        super().__init__()
        self.alpha = alpha
        self.gamma = gamma
        self.label_smoothing = label_smoothing

    def forward(self, inputs: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
        if self.label_smoothing > 0:
            targets = targets * (1 - self.label_smoothing) + 0.5 * self.label_smoothing
        p = torch.sigmoid(inputs)
        ce = nn.functional.binary_cross_entropy_with_logits(inputs, targets, reduction="none")
        p_t = p * targets + (1 - p) * (1 - targets)
        focal_weight = (1 - p_t) ** self.gamma
        if self.alpha >= 0:
            alpha_t = self.alpha * targets + (1 - self.alpha) * (1 - targets)
            focal_weight = alpha_t * focal_weight
        return (focal_weight * ce).mean()


# ── metrics ────────────────────────────────────────────────────────────

def _binary_metrics(preds: torch.Tensor, targets: torch.Tensor) -> Dict[str, float]:
    tp = ((preds == 1) & (targets == 1)).sum().item()
    tn = ((preds == 0) & (targets == 0)).sum().item()
    fp = ((preds == 1) & (targets == 0)).sum().item()
    fn = ((preds == 0) & (targets == 1)).sum().item()
    total = tp + tn + fp + fn
    acc = (tp + tn) / max(total, 1)
    prec = tp / max(tp + fp, 1)
    rec = tp / max(tp + fn, 1)
    f1 = 2 * prec * rec / max(prec + rec, 1e-8)
    spec = tn / max(tn + fp, 1)
    bal_acc = (rec + spec) / 2.0
    return {
        "accuracy": acc, "precision": prec, "recall": rec, "f1": f1,
        "specificity": spec, "balanced_accuracy": bal_acc,
        "tp": int(tp), "tn": int(tn), "fp": int(fp), "fn": int(fn),
    }


def _compute_roc_auc(probs: np.ndarray, targets: np.ndarray) -> float:
    if len(np.unique(targets)) < 2:
        return 0.0
    n_pos = (targets == 1).sum()
    n_neg = (targets == 0).sum()
    if n_pos == 0 or n_neg == 0:
        return 0.0
    desc = np.argsort(-probs)
    sorted_t = targets[desc]
    tp_cum = np.cumsum(sorted_t)
    fp_cum = np.arange(1, len(sorted_t) + 1) - tp_cum
    tpr = np.concatenate([[0], tp_cum / n_pos])
    fpr = np.concatenate([[0], fp_cum / n_neg])
    return float(np.trapezoid(tpr, fpr))


def _compute_pr_auc(probs: np.ndarray, targets: np.ndarray) -> float:
    n_pos = (targets == 1).sum()
    if n_pos == 0 or len(np.unique(targets)) < 2:
        return 0.0
    desc = np.argsort(-probs)
    sorted_t = targets[desc]
    tp_cum = np.cumsum(sorted_t)
    precision = tp_cum / np.arange(1, len(sorted_t) + 1)
    recall = tp_cum / n_pos
    precision = np.concatenate([[1.0], precision])
    recall = np.concatenate([[0.0], recall])
    return float(np.trapezoid(precision, recall))


# ── dataset for clip-level features ───────────────────────────────────

_BLACKLIST: Optional[set] = None

def _load_blacklist() -> set:
    global _BLACKLIST
    if _BLACKLIST is not None:
        return _BLACKLIST
    _BLACKLIST = set()
    bl_path = Path(__file__).resolve().parent.parent / "outputs" / "manifests" / "blacklist.json"
    if bl_path.exists():
        with open(bl_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        for entry in data.get("bad_clips", []):
            _BLACKLIST.add((entry.get("split", ""), entry.get("action_id", ""), entry.get("clip", "")))
    return _BLACKLIST


class ClipFeatureDataset(Dataset):
    """Loads pre-extracted R(2+1)D clip-level features.

    Each sample returns:
        features: (V, D) — V views, D=512. Padded views are zeros.
        view_mask: (V,) bool
        binary_label: int
    """

    def __init__(self, cfg: SimpleNamespace, split: str):
        self.split = split
        self.num_views: int = cfg.dataset.num_views
        self.feat_dim: int = cfg.model.backbone_feature_dim

        # Augmentation (train only)
        self._feat_noise = 0.0
        self._view_drop_p = 0.0
        if split == "train":
            aug = getattr(cfg, "augmentation", None)
            if aug and getattr(aug, "enabled", False):
                self._feat_noise = getattr(aug, "feature_noise", 0.0)
                self._view_drop_p = getattr(aug, "view_drop_p", 0.0)

        self.debug = getattr(cfg.debug, "enabled", False) if hasattr(cfg, "debug") else False
        self.max_samples = getattr(cfg.debug, "max_samples", 0) if hasattr(cfg, "debug") else 0

        features_dir = Path(cfg.paths.features_dir) / split
        dataset_dir = Path(cfg.project.dataset_dir) / split
        self._samples = self._build_index(features_dir, dataset_dir)
        logger.info("ClipFeatureDataset split=%s  samples=%d  num_views=%d", split, len(self._samples), self.num_views)

    def _build_index(self, features_dir: Path, dataset_dir: Path) -> List[Dict[str, Any]]:
        ann_path = dataset_dir / "annotations.json"
        if not ann_path.exists():
            raise FileNotFoundError(f"Annotations not found: {ann_path}")
        with open(ann_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        blacklist = _load_blacklist()
        actions = data.get("Actions", {})
        samples: List[Dict[str, Any]] = []

        for action_id, ann in actions.items():
            clips_meta = ann.get("Clips", [])
            feat_paths: List[Path] = []
            for cm in clips_meta:
                clip_name = cm["Url"].split("/")[-1]
                if (self.split, str(action_id), clip_name) in blacklist:
                    continue
                fp = features_dir / f"action_{action_id}" / f"{clip_name}.pt"
                if fp.exists():
                    feat_paths.append(fp)
            if not feat_paths:
                continue
            labels = get_labels(ann, "binary")
            if labels["binary_label"] == -1:
                continue
            samples.append({"action_id": str(action_id), "feat_paths": feat_paths, "labels": labels})

        if self.debug and self.max_samples > 0:
            samples = samples[:self.max_samples]
        return samples

    def __len__(self) -> int:
        return len(self._samples)

    def __getitem__(self, idx: int) -> Dict[str, Any]:
        sample = self._samples[idx]
        paths = sample["feat_paths"]
        n_views = min(self.num_views, len(paths))

        view_features: List[torch.Tensor] = []
        for path in paths[:n_views]:
            feat = torch.load(path, weights_only=True).float()  # (512,)
            view_features.append(feat)

        # Feature noise (train)
        if self._feat_noise > 0:
            for i in range(len(view_features)):
                view_features[i] = view_features[i] + torch.randn_like(view_features[i]) * self._feat_noise

        # View drop (train, only if >1 real view)
        if self._view_drop_p > 0 and len(view_features) > 1:
            if torch.rand(1).item() < self._view_drop_p:
                drop_idx = torch.randint(len(view_features), (1,)).item()
                view_features[drop_idx] = torch.zeros_like(view_features[drop_idx])

        # Pad to num_views
        dummy = torch.zeros(self.feat_dim)
        view_mask = [True] * len(view_features)
        while len(view_features) < self.num_views:
            view_features.append(dummy)
            view_mask.append(False)

        features = torch.stack(view_features, dim=0)  # (V, D)
        return {
            "features": features,
            "view_mask": torch.tensor(view_mask, dtype=torch.bool),
            "binary_label": sample["labels"]["binary_label"],
            "sample_id": sample["action_id"],
        }

    def get_label_counts(self) -> Dict[str, Dict[int, int]]:
        ctr: Dict[int, int] = Counter()
        for s in self._samples:
            ctr[s["labels"]["binary_label"]] += 1
        return {"binary": dict(ctr)}


def _collate(batch: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "features": torch.stack([b["features"] for b in batch]),
        "view_mask": torch.stack([b["view_mask"] for b in batch]),
        "binary_label": torch.tensor([b["binary_label"] for b in batch], dtype=torch.long),
        "sample_id": [b["sample_id"] for b in batch],
    }


def build_dataloader(cfg: SimpleNamespace, split: str) -> Tuple[ClipFeatureDataset, DataLoader]:
    ds = ClipFeatureDataset(cfg, split)
    is_train = split == "train"

    sampler = None
    shuffle = cfg.loader.shuffle if is_train else False
    if is_train and getattr(cfg.loader, "balanced_sampling", False):
        labels = [s["labels"]["binary_label"] for s in ds._samples]
        counts = {0: labels.count(0), 1: labels.count(1)}
        weight_per_class = {k: 1.0 / max(v, 1) for k, v in counts.items()}
        sample_weights = [weight_per_class[l] for l in labels]
        sampler = WeightedRandomSampler(sample_weights, num_samples=len(ds), replacement=True)
        shuffle = False

    loader = DataLoader(
        ds, batch_size=cfg.loader.batch_size, shuffle=shuffle, sampler=sampler,
        num_workers=0, pin_memory=cfg.loader.pin_memory, drop_last=cfg.loader.drop_last,
        collate_fn=_collate,
    )
    return ds, loader


# ── warmup + cosine ───────────────────────────────────────────────────

class WarmupCosineScheduler:
    def __init__(self, optimizer, warmup_epochs: int, total_epochs: int, min_lr: float):
        self.optimizer = optimizer
        self.warmup_epochs = warmup_epochs
        self.total_epochs = total_epochs
        self.min_lr = min_lr
        self.base_lrs = [pg["lr"] for pg in optimizer.param_groups]

    def step(self, epoch: int):
        if epoch < self.warmup_epochs:
            scale = (epoch + 1) / max(self.warmup_epochs, 1)
        else:
            progress = (epoch - self.warmup_epochs) / max(self.total_epochs - self.warmup_epochs, 1)
            scale = 0.5 * (1 + math.cos(math.pi * progress))
        for pg, base_lr in zip(self.optimizer.param_groups, self.base_lrs):
            pg["lr"] = max(self.min_lr, base_lr * scale)


# ── train one epoch ───────────────────────────────────────────────────

def train_one_epoch(
    model: nn.Module, loader: DataLoader, criterion: nn.Module,
    optimizer: torch.optim.Optimizer, device: torch.device,
    writer: SummaryWriter, epoch: int, global_step: int, log_interval: int,
) -> Tuple[float, Dict[str, float], int]:
    model.train()
    running_loss = 0.0
    all_preds, all_targets = [], []

    for step, batch in enumerate(loader):
        features = batch["features"].to(device, non_blocking=True)
        view_mask = batch["view_mask"].to(device, non_blocking=True)
        target = batch["binary_label"].float().to(device, non_blocking=True)

        logits = model(features, view_mask=view_mask).squeeze(-1)
        loss = criterion(logits, target)

        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

        running_loss += loss.item()
        with torch.no_grad():
            pred = (logits.detach().sigmoid() >= 0.5).long()
            all_preds.append(pred.cpu())
            all_targets.append(batch["binary_label"])

        global_step += 1
        if step % log_interval == 0 and step > 0:
            writer.add_scalar("train/step_loss", loss.item(), global_step)

    avg_loss = running_loss / max(len(loader), 1)
    metrics = _binary_metrics(torch.cat(all_preds), torch.cat(all_targets))
    return avg_loss, metrics, global_step


# ── validate ──────────────────────────────────────────────────────────

@torch.no_grad()
def validate(model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device):
    model.eval()
    running_loss = 0.0
    all_logits, all_targets = [], []

    for batch in loader:
        features = batch["features"].to(device, non_blocking=True)
        view_mask = batch["view_mask"].to(device, non_blocking=True)
        target = batch["binary_label"].float().to(device, non_blocking=True)

        logits = model(features, view_mask=view_mask).squeeze(-1)
        loss = criterion(logits, target)

        running_loss += loss.item()
        all_logits.append(logits.cpu())
        all_targets.append(batch["binary_label"])

    avg_loss = running_loss / max(len(loader), 1)
    logits_cat = torch.cat(all_logits)
    targets_cat = torch.cat(all_targets)
    preds_cat = (logits_cat.sigmoid() >= 0.5).long()
    metrics = _binary_metrics(preds_cat, targets_cat)

    probs_np = logits_cat.sigmoid().numpy()
    targets_np = targets_cat.numpy().astype(float)
    metrics["roc_auc"] = _compute_roc_auc(probs_np, targets_np)
    metrics["pr_auc"] = _compute_pr_auc(probs_np, targets_np)
    return avg_loss, metrics


# ── checkpoint ─────────────────────────────────────────────────────────

def _save_checkpoint(path, model, optimizer, scheduler, epoch, best_metric, global_step, cfg):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    torch.save({
        "epoch": epoch,
        "model_state_dict": model.state_dict(),
        "optimizer_state_dict": optimizer.state_dict(),
        "scheduler_base_lrs": scheduler.base_lrs,
        "best_metric": best_metric,
        "global_step": global_step,
        "config": config_to_dict(cfg),
    }, path)


# ── main ──────────────────────────────────────────────────────────────

def train(cfg: SimpleNamespace) -> None:
    seed_everything(cfg.project.seed)
    device = get_device()
    logger.info("Device: %s", device)

    # Log file
    log_file = os.path.join(cfg.project.output_dir, "v7_train_log.txt")
    os.makedirs(os.path.dirname(log_file), exist_ok=True)
    fh = logging.FileHandler(log_file, mode="w", encoding="utf-8")
    fh.setFormatter(logging.Formatter("[%(asctime)s %(name)s %(levelname)s] %(message)s", datefmt="%H:%M:%S"))
    logging.getLogger().addHandler(fh)
    logging.getLogger().setLevel(logging.INFO)

    # Data
    logger.info("Loading clip-level R(2+1)D features...")
    train_ds, train_loader = build_dataloader(cfg, "train")
    val_ds, val_loader = build_dataloader(cfg, "valid")
    logger.info("Train: %d actions   Val: %d actions", len(train_ds), len(val_ds))

    train_counts = train_ds.get_label_counts()["binary"]
    val_counts = val_ds.get_label_counts()["binary"]
    logger.info("Train labels: foul=%d  no_foul=%d (%.1f%% foul)",
                train_counts.get(1, 0), train_counts.get(0, 0),
                train_counts.get(1, 0) * 100 / max(len(train_ds), 1))
    logger.info("Val labels: foul=%d  no_foul=%d (%.1f%% foul)",
                val_counts.get(1, 0), val_counts.get(0, 0),
                val_counts.get(1, 0) * 100 / max(len(val_ds), 1))

    # Model
    model = build_model_v7(cfg).to(device)
    pc = model.count_params()
    logger.info("Model: %s  total=%s  trainable=%s",
                cfg.model.name, f"{pc['total']:,}", f"{pc['trainable']:,}")

    # Loss
    ls = getattr(cfg.training, "label_smoothing", 0.0)
    loss_type = getattr(cfg.training, "loss_type", "focal")
    if loss_type == "bce":
        pw = getattr(cfg.training, "bce_pos_weight", None)
        if pw is not None:
            criterion = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([pw], device=device))
            logger.info("Loss: BCE  pos_weight=%.2f", pw)
        else:
            criterion = nn.BCEWithLogitsLoss()
            logger.info("Loss: BCE")
    else:
        criterion = SigmoidFocalLoss(cfg.training.focal_alpha, cfg.training.focal_gamma, ls)
        logger.info("Loss: Focal  alpha=%.2f  gamma=%.1f  smoothing=%.2f",
                    cfg.training.focal_alpha, cfg.training.focal_gamma, ls)

    # Optimizer
    optimizer = torch.optim.AdamW(model.parameters(), lr=cfg.training.head_lr, weight_decay=cfg.training.weight_decay)
    logger.info("AdamW  lr=%.6f  wd=%.3f", cfg.training.head_lr, cfg.training.weight_decay)

    # Scheduler
    warmup = getattr(cfg.training, "warmup_epochs", 0)
    scheduler = WarmupCosineScheduler(optimizer, warmup, cfg.training.epochs, cfg.training.min_lr)

    # TensorBoard
    os.makedirs(cfg.paths.tensorboard_dir, exist_ok=True)
    writer = SummaryWriter(log_dir=cfg.paths.tensorboard_dir)

    # State
    best_metric = 0.0
    patience_counter = 0
    global_step = 0
    ckpt_metric = cfg.training.checkpoint_metric
    os.makedirs(cfg.paths.checkpoint_dir, exist_ok=True)
    collapse_counter = 0

    logger.info("=" * 60)
    logger.info("Trivial baselines: always-foul bal_acc=0.500 | always-no-foul bal_acc=0.500")
    logger.info("Previous best (V5 frozen CLIP): val_bal=0.601, ROC-AUC=0.604")
    logger.info("=" * 60)

    for epoch in range(1, cfg.training.epochs + 1):
        t0 = time.time()
        scheduler.step(epoch - 1)
        cur_lr = optimizer.param_groups[0]["lr"]

        train_loss, train_metrics, global_step = train_one_epoch(
            model, train_loader, criterion, optimizer, device,
            writer, epoch, global_step, cfg.training.log_interval,
        )

        if np.isnan(train_loss):
            logger.error("NaN loss at epoch %d — aborting.", epoch)
            break

        writer.add_scalar("train/epoch_loss", train_loss, epoch)
        writer.add_scalar("lr", cur_lr, epoch)

        # Validate
        val_loss, val_metrics = validate(model, val_loader, criterion, device)
        for k, v in val_metrics.items():
            writer.add_scalar(f"val/{k}", v, epoch)
        writer.add_scalar("val/epoch_loss", val_loss, epoch)

        elapsed = time.time() - t0

        val_str = (
            f"  val_loss={val_loss:.4f}  "
            f"val_bal={val_metrics['balanced_accuracy']:.3f}  "
            f"val_f1={val_metrics['f1']:.3f}  "
            f"val_auc={val_metrics.get('roc_auc', 0):.3f}  "
            f"val_prauc={val_metrics.get('pr_auc', 0):.3f}  "
            f"[TP={val_metrics['tp']} TN={val_metrics['tn']} "
            f"FP={val_metrics['fp']} FN={val_metrics['fn']}]"
        )

        # Collapse detection (after warmup)
        if epoch > warmup:
            if val_metrics["tp"] == 0 and val_metrics["fn"] > 0:
                collapse_counter += 1
                logger.warning("COLLAPSE: predicting all no-foul (%d consecutive)", collapse_counter)
            elif val_metrics["tn"] == 0 and val_metrics["fp"] > 0:
                collapse_counter += 1
                logger.warning("COLLAPSE: predicting all foul (%d consecutive)", collapse_counter)
            else:
                collapse_counter = 0
            if collapse_counter >= 5:
                logger.error("Collapsed for 5 epochs — aborting.")
                break

        logger.info(
            "Epoch %d/%d  lr=%.6f  train_loss=%.4f  train_bal=%.3f%s  [%.1fs]",
            epoch, cfg.training.epochs, cur_lr, train_loss,
            train_metrics["balanced_accuracy"], val_str, elapsed,
        )

        # Checkpoint
        current_metric = val_metrics.get(ckpt_metric, val_metrics["f1"])
        if current_metric > best_metric:
            best_metric = current_metric
            patience_counter = 0
            _save_checkpoint(
                os.path.join(cfg.paths.checkpoint_dir, "best.pt"),
                model, optimizer, scheduler, epoch, best_metric, global_step, cfg,
            )
            logger.info("  -> Saved best (%s=%.4f)", ckpt_metric, best_metric)
        else:
            patience_counter += 1

        # Worse-than-baseline guard
        if epoch > warmup + 5 and best_metric <= 0.505:
            logger.error("Not beating baseline after %d epochs (best=%.4f) — aborting.", epoch, best_metric)
            break

        # Save last
        if not getattr(cfg.training, "save_best_only", False):
            _save_checkpoint(
                os.path.join(cfg.paths.checkpoint_dir, "last.pt"),
                model, optimizer, scheduler, epoch, best_metric, global_step, cfg,
            )

        # Early stopping
        patience = cfg.training.early_stopping_patience
        if patience > 0 and patience_counter >= patience:
            logger.info("Early stopping at epoch %d (patience=%d)", epoch, patience)
            break

    writer.close()
    logger.info("Training complete. Best %s = %.4f", ckpt_metric, best_metric)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train foul detector v7 (R(2+1)D features)")
    parser.add_argument("--config", type=str, default=None)
    parser.add_argument("--epochs", type=int, default=None)
    parser.add_argument("--seed", type=int, default=None, help="Override seed (also redirects outputs to seed-specific dirs)")
    parser.add_argument("--debug", action="store_true")
    args = parser.parse_args()

    overrides: dict = {}
    if args.epochs is not None:
        overrides.setdefault("training", {})["epochs"] = args.epochs
    if args.debug:
        overrides.setdefault("debug", {})["enabled"] = True
    if args.seed is not None:
        overrides.setdefault("project", {})["seed"] = args.seed

    config_path = args.config or str(Path(__file__).resolve().parent.parent / "configs" / "v7_r2plus1d.yaml")
    cfg = load_config(config_path, overrides=overrides)

    # Redirect output dirs when seed is overridden so runs don't collide
    if args.seed is not None:
        foul_root = Path(__file__).resolve().parent.parent
        seed_tag = f"seed_{args.seed}"
        cfg.paths.checkpoint_dir = str(foul_root / "outputs_v7" / "seed_runs" / seed_tag / "checkpoints")
        cfg.paths.tensorboard_dir = str(foul_root / "logs_v7" / "seed_runs" / seed_tag)
        cfg.project.output_dir = str(foul_root / "outputs_v7" / "seed_runs" / seed_tag)
        cfg.project.log_dir = str(foul_root / "logs_v7" / "seed_runs" / seed_tag)
        os.makedirs(cfg.paths.checkpoint_dir, exist_ok=True)
        os.makedirs(cfg.paths.tensorboard_dir, exist_ok=True)

    train(cfg)


if __name__ == "__main__":
    main()
