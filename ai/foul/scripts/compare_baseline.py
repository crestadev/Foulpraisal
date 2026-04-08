"""
Compare SoccerNet VARS baseline (14_model.pth.tar) vs our V7c ensemble
on the MVFouls validation set.

Both models are evaluated on the **same binary task**: foul vs no-foul.

The VARS baseline outputs 4-class offence-severity logits:
    [No offence, Offence+No card, Offence+Yellow, Offence+Red]
We collapse classes 1-3 → "foul" and class 0 → "no_foul" for comparison.

Usage
=====
    cd ai/foul
    python -m scripts.compare_baseline
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import (
    balanced_accuracy_score,
    roc_auc_score,
    confusion_matrix,
    classification_report,
)
from torchvision.io.video import read_video
from torchvision.models.video import mvit_v2_s, MViT_V2_S_Weights
from torchvision.models.video import r2plus1d_18, R2Plus1D_18_Weights
from torchvision import transforms

# ── paths ──────────────────────────────────────────────────────────────
FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.config import load_config
from src.model_v7 import build_model_v7
from src.utils import get_device

DATASET_DIR = FOUL_ROOT / "datasets"
VALID_ANNOTATIONS = DATASET_DIR / "valid" / "annotations.json"
_MODELS_DIR = FOUL_ROOT.parent / "using_models" / "foul"
BASELINE_CKPT = _MODELS_DIR / "soccernet_baseline" / "14_model.pth.tar"
OUR_CKPT = _MODELS_DIR / "v7c_best.pt"
OUR_CONFIG = FOUL_ROOT / "configs" / "v7b_attn.yaml"
ENSEMBLE_CKPTS = [
    _MODELS_DIR / "ensemble" / "seed_123_best.pt",
    _MODELS_DIR / "ensemble" / "seed_3407_best.pt",
    _MODELS_DIR / "ensemble" / "seed_7_best.pt",
]

# VARS baseline settings (from the repo README)
VARS_START_FRAME = 63
VARS_END_FRAME = 87
VARS_FPS = 17
VARS_NUM_VIEWS = 5  # "all views" mode


# =====================================================================
# VARS baseline model reconstruction
# =====================================================================

def batch_tensor(tensor, dim=1, squeeze=False):
    batch_size, dim_size = tensor.shape[0], tensor.shape[dim]
    returned_size = list(tensor.shape)
    returned_size[0] = batch_size * dim_size
    returned_size[dim] = 1
    if squeeze:
        return tensor.transpose(0, dim).reshape(returned_size).squeeze_(dim)
    else:
        return tensor.transpose(0, dim).reshape(returned_size)


def unbatch_tensor(tensor, batch_size, dim=1, unsqueeze=False):
    fake_batch_size = tensor.shape[0]
    nb_chunks = int(fake_batch_size / batch_size)
    if unsqueeze:
        return torch.cat(
            torch.chunk(tensor.unsqueeze_(dim), nb_chunks, dim=0), dim=dim
        ).contiguous()
    else:
        return torch.cat(
            torch.chunk(tensor, nb_chunks, dim=0), dim=dim
        ).contiguous()


class WeightedAggregate(nn.Module):
    def __init__(self, model, feat_dim, lifting_net=nn.Sequential()):
        super().__init__()
        self.model = model
        self.lifting_net = lifting_net
        self.feature_dim = feat_dim
        r1, r2 = -1, 1
        self.attention_weights = nn.Parameter(
            (r1 - r2) * torch.rand(feat_dim, feat_dim) + r2
        )
        self.normReLu = nn.Sequential(nn.LayerNorm(feat_dim), nn.ReLU())
        self.relu = nn.ReLU()

    def forward(self, mvimages):
        B, V, C, D, H, W = mvimages.shape
        aux = self.lifting_net(
            unbatch_tensor(
                self.model(batch_tensor(mvimages, dim=1, squeeze=True)),
                B,
                dim=1,
                unsqueeze=True,
            )
        )
        aux = torch.matmul(aux, self.attention_weights)
        aux_t = aux.permute(0, 2, 1)
        prod = torch.bmm(aux, aux_t)
        relu_res = self.relu(prod)
        aux_sum = torch.sum(
            torch.reshape(relu_res, (B, V * V)).T, dim=0
        ).unsqueeze(0)
        final_attention_weights = torch.div(
            torch.reshape(relu_res, (B, V * V)).T, aux_sum.squeeze(0)
        )
        final_attention_weights = final_attention_weights.T
        final_attention_weights = torch.reshape(
            final_attention_weights, (B, V, V)
        )
        final_attention_weights = torch.sum(final_attention_weights, 1)
        output = torch.mul(aux.squeeze(), final_attention_weights.unsqueeze(-1))
        output = torch.sum(output, 1)
        return output.squeeze(), final_attention_weights


class ViewMaxAggregate(nn.Module):
    def __init__(self, model, lifting_net=nn.Sequential()):
        super().__init__()
        self.model = model
        self.lifting_net = lifting_net

    def forward(self, mvimages):
        B, V, C, D, H, W = mvimages.shape
        aux = self.lifting_net(
            unbatch_tensor(
                self.model(batch_tensor(mvimages, dim=1, squeeze=True)),
                B,
                dim=1,
                unsqueeze=True,
            )
        )
        pooled_view = torch.max(aux, dim=1)[0]
        return pooled_view.squeeze(), aux


class MVAggregate(nn.Module):
    def __init__(self, model, agr_type="max", feat_dim=400, lifting_net=nn.Sequential()):
        super().__init__()
        self.agr_type = agr_type

        self.inter = nn.Sequential(
            nn.LayerNorm(feat_dim),
            nn.Linear(feat_dim, feat_dim),
            nn.Linear(feat_dim, feat_dim),
        )
        self.fc_offence = nn.Sequential(
            nn.LayerNorm(feat_dim),
            nn.Linear(feat_dim, feat_dim),
            nn.Linear(feat_dim, 4),
        )
        self.fc_action = nn.Sequential(
            nn.LayerNorm(feat_dim),
            nn.Linear(feat_dim, feat_dim),
            nn.Linear(feat_dim, 8),
        )

        if agr_type == "max":
            self.aggregation_model = ViewMaxAggregate(model=model, lifting_net=lifting_net)
        elif agr_type == "mean":
            raise NotImplementedError
        else:
            self.aggregation_model = WeightedAggregate(
                model=model, feat_dim=feat_dim, lifting_net=lifting_net
            )

    def forward(self, mvimages):
        pooled_view, attention = self.aggregation_model(mvimages)
        inter = self.inter(pooled_view)
        pred_action = self.fc_action(inter)
        pred_offence_severity = self.fc_offence(inter)
        return pred_offence_severity, pred_action, attention


class MVNetwork(nn.Module):
    def __init__(self, net_name="mvit_v2_s", agr_type="attention", lifting_net=nn.Sequential()):
        super().__init__()
        self.net_name = net_name
        self.feat_dim = 400  # mvit_v2_s output dim

        if net_name == "mvit_v2_s":
            network = mvit_v2_s(weights=MViT_V2_S_Weights.DEFAULT)
        elif net_name == "r2plus1d_18":
            network = r2plus1d_18(weights=R2Plus1D_18_Weights.DEFAULT)
            self.feat_dim = 512
        else:
            network = mvit_v2_s(weights=MViT_V2_S_Weights.DEFAULT)

        network.fc = nn.Sequential()  # remove final classifier

        self.mvnetwork = MVAggregate(
            model=network,
            agr_type=agr_type,
            feat_dim=self.feat_dim,
            lifting_net=lifting_net,
        )

    def forward(self, mvimages):
        return self.mvnetwork(mvimages)


# =====================================================================
# Data loading helpers
# =====================================================================

def load_valid_annotations():
    """Load validation annotations and return list of (action_id, binary_label, clips)."""
    with open(VALID_ANNOTATIONS) as f:
        data = json.load(f)

    samples = []
    for action_id, ann in data["Actions"].items():
        offence = ann.get("Offence", "").strip()
        action_class = ann.get("Action class", "").strip()
        severity = ann.get("Severity", "").strip()

        # Skip ambiguous (same filtering as SoccerNet baseline)
        if action_class == "" or action_class == "Dont know":
            continue
        if (offence == "" or offence == "Between") and action_class != "Dive":
            continue
        if (
            (severity == "" or severity == "2.0" or severity == "4.0")
            and action_class != "Dive"
            and offence != "No offence"
            and offence != "No Offence"
        ):
            continue

        # Resolve ambiguous offence/severity for class mapping
        if offence == "" or offence == "Between":
            offence = "Offence"
        if severity == "" or severity == "2.0" or severity == "4.0":
            severity = "1.0"

        # Binary: 0 = no foul, 1 = foul
        if offence in ("No offence", "No Offence"):
            binary = 0
        else:
            binary = 1

        # 4-class offence-severity
        if offence in ("No offence", "No Offence"):
            off_sev = 0
        elif offence == "Offence" and severity == "1.0":
            off_sev = 1
        elif offence == "Offence" and severity == "3.0":
            off_sev = 2
        elif offence == "Offence" and severity == "5.0":
            off_sev = 3
        else:
            off_sev = 1  # fallback

        clip_dir = DATASET_DIR / "valid" / f"action_{action_id}"
        clips = sorted(clip_dir.glob("clip_*.mp4"))

        if not clips:
            continue

        samples.append({
            "action_id": action_id,
            "binary_label": binary,
            "offence_severity": off_sev,
            "clip_paths": [str(c) for c in clips],
        })

    return samples


def load_clip_vars(path, start=VARS_START_FRAME, end=VARS_END_FRAME, fps=VARS_FPS):
    """Load a clip the way the VARS baseline does: subsample to target fps."""
    video, _, _ = read_video(path, output_format="THWC")
    frames = video[start:end, :, :, :]

    factor = (end - start) / (((end - start) / 25) * fps)

    selected = []
    for j in range(len(frames)):
        if j % factor < 1:
            selected.append(frames[j])

    if not selected:
        # Fallback: take whatever frames exist
        selected = [frames[j] for j in range(min(len(frames), 16))]

    clip = torch.stack(selected)  # (T, H, W, C)
    clip = clip.permute(0, 3, 1, 2).float() / 255.0  # (T, C, H, W)

    # MViTv2-S expects 224x224
    resize = transforms.Compose([
        transforms.Resize((224, 224), antialias=True),
        transforms.Normalize(
            mean=[0.45, 0.45, 0.45],
            std=[0.225, 0.225, 0.225],
        ),
    ])
    clip = torch.stack([resize(f) for f in clip])  # (T, C, H, W)
    clip = clip.permute(1, 0, 2, 3)  # (C, T, H, W)
    return clip


def load_clip_ours(path, clip_len=41, image_size=224):
    """Load a clip the way our R(2+1)D pipeline does."""
    video, _, _ = read_video(path, output_format="THWC")
    T = video.shape[0]

    # Center-crop in time
    if T >= clip_len:
        start = (T - clip_len) // 2
        frames = video[start : start + clip_len]
    else:
        frames = video
        pad = clip_len - T
        frames = torch.cat([frames, frames[-1:].expand(pad, -1, -1, -1)], dim=0)

    frames = frames.permute(0, 3, 1, 2).float() / 255.0  # (T, C, H, W)

    resize = transforms.Compose([
        transforms.Resize((image_size, image_size), antialias=True),
        transforms.Normalize(
            mean=[0.43216, 0.394666, 0.37645],
            std=[0.22803, 0.22145, 0.216989],
        ),
    ])
    frames = torch.stack([resize(f) for f in frames])  # (T, C, H, W)
    clip = frames.permute(1, 0, 2, 3)  # (C, T, H, W)
    return clip


# =====================================================================
# Evaluation
# =====================================================================

@torch.no_grad()
def evaluate_vars_baseline(samples, device):
    """Evaluate the SoccerNet VARS baseline on binary foul/no-foul."""
    print("\n" + "=" * 60)
    print("  SoccerNet VARS Baseline (14_model.pth.tar)")
    print("=" * 60)

    # Build model
    model = MVNetwork(net_name="mvit_v2_s", agr_type="attention")

    # Load checkpoint
    ckpt = torch.load(str(BASELINE_CKPT), map_location=device, weights_only=False)
    print(f"  Checkpoint epoch: {ckpt['epoch']}")

    # Strip 'mvnetwork.' prefix from state dict
    sd = {}
    for k, v in ckpt["state_dict"].items():
        if k.startswith("mvnetwork."):
            sd[k[len("mvnetwork."):]] = v
        else:
            sd[k] = v

    model.mvnetwork.load_state_dict(sd, strict=True)
    model.eval().to(device)
    print("  Model loaded successfully")

    y_true = []
    y_pred = []
    y_prob = []
    errors = 0

    t0 = time.time()
    for i, s in enumerate(samples):
        try:
            clips = s["clip_paths"]
            view_tensors = []
            for cp in clips[:4]:  # max 4 views
                try:
                    ct = load_clip_vars(cp)
                    view_tensors.append(ct)
                except Exception:
                    continue

            if not view_tensors:
                errors += 1
                continue

            # Pad to at least 2 views (model expects B, V, C, D, H, W)
            while len(view_tensors) < 2:
                view_tensors.append(view_tensors[0])

            views = torch.stack(view_tensors).unsqueeze(0).to(device)  # (1, V, C, D, H, W)

            pred_offence, pred_action, attn = model(views)
            # pred_offence shape: (4,) → [No offence, Off+NoCard, Off+Yellow, Off+Red]
            probs = torch.softmax(pred_offence.squeeze(), dim=-1)

            # Binary mapping: class 0 = no foul, classes 1-3 = foul
            prob_foul = probs[1:].sum().item()
            pred_label = 1 if prob_foul >= 0.5 else 0

            y_true.append(s["binary_label"])
            y_pred.append(pred_label)
            y_prob.append(prob_foul)

        except Exception as e:
            errors += 1
            if errors <= 3:
                print(f"  [WARN] action_{s['action_id']}: {e}")

        if (i + 1) % 10 == 0 or i == len(samples) - 1:
            elapsed_so_far = time.time() - t0
            rate = (i + 1) / elapsed_so_far if elapsed_so_far > 0 else 0
            eta = (len(samples) - i - 1) / rate if rate > 0 else 0
            print(f"  [{i+1}/{len(samples)}] {elapsed_so_far:.0f}s elapsed, ~{eta:.0f}s remaining", flush=True)

    elapsed = time.time() - t0
    print(f"  Done in {elapsed:.1f}s ({errors} errors)")

    return np.array(y_true), np.array(y_pred), np.array(y_prob)


@torch.no_grad()
def evaluate_our_ensemble(samples, device):
    """Evaluate our V7c ensemble on binary foul/no-foul."""
    print("\n" + "=" * 60)
    print("  Our V7c Ensemble (4 seeds)")
    print("=" * 60)

    cfg = load_config(str(OUR_CONFIG))

    # Backbone
    backbone = r2plus1d_18(weights=R2Plus1D_18_Weights.KINETICS400_V1)
    backbone.fc = nn.Identity()
    backbone.eval().to(device)
    for p in backbone.parameters():
        p.requires_grad = False

    # Load all heads
    heads = []
    for ckpt_path in [OUR_CKPT] + ENSEMBLE_CKPTS:
        if ckpt_path.exists():
            head = build_model_v7(cfg).to(device)
            ck = torch.load(str(ckpt_path), map_location=device, weights_only=False)
            head.load_state_dict(ck["model_state_dict"])
            head.eval()
            heads.append(head)
    print(f"  Ensemble heads loaded: {len(heads)}")

    num_views = cfg.dataset.num_views
    feat_dim = cfg.model.backbone_feature_dim

    # Use pre-extracted features if available (much faster)
    feat_dir = FOUL_ROOT / "outputs_v7" / "features" / "valid"
    use_preextracted = feat_dir.is_dir()

    if not use_preextracted:
        clip_len = cfg.dataset.clip_len
        image_size = cfg.dataset.image_size
        print("  Using raw video (no pre-extracted features found)")
    else:
        print(f"  Using pre-extracted features from {feat_dir}")

    y_true = []
    y_pred = []
    y_prob = []
    errors = 0

    t0 = time.time()
    for i, s in enumerate(samples):
        try:
            aid = s["action_id"]
            view_features = []

            if use_preextracted:
                # Load pre-extracted features
                action_feat_dir = feat_dir / f"action_{aid}"
                if action_feat_dir.is_dir():
                    clip_files = sorted(action_feat_dir.glob("clip_*.pt"))
                    for cf in clip_files[:num_views]:
                        feat = torch.load(str(cf), map_location=device, weights_only=True)
                        if feat.dim() == 2:
                            feat = feat.squeeze(0)
                        view_features.append(feat)
            else:
                clips = s["clip_paths"]
                for cp in clips[:num_views]:
                    try:
                        ct = load_clip_ours(cp, clip_len, image_size)
                        ct = ct.unsqueeze(0).to(device)
                        feat = backbone(ct).squeeze(0)
                        view_features.append(feat)
                    except Exception:
                        continue

            if not view_features:
                errors += 1
                continue

            n_loaded = len(view_features)
            while len(view_features) < num_views:
                view_features.append(torch.zeros(feat_dim, device=device))

            n_real = min(n_loaded, num_views)
            mask_list = [True] * n_real + [False] * (num_views - n_real)
            features = torch.stack(view_features).unsqueeze(0)
            view_mask = torch.tensor([mask_list], dtype=torch.bool, device=device)

            probs = []
            for h in heads:
                logit = h(features, view_mask=view_mask).squeeze()
                probs.append(torch.sigmoid(logit).item())

            prob = sum(probs) / len(probs)
            pred_label = 1 if prob >= 0.5 else 0

            y_true.append(s["binary_label"])
            y_pred.append(pred_label)
            y_prob.append(prob)

        except Exception as e:
            errors += 1
            if errors <= 3:
                print(f"  [WARN] action_{s['action_id']}: {e}")

        if (i + 1) % 10 == 0 or i == len(samples) - 1:
            elapsed_so_far = time.time() - t0
            rate = (i + 1) / elapsed_so_far if elapsed_so_far > 0 else 0
            eta = (len(samples) - i - 1) / rate if rate > 0 else 0
            print(f"  [{i+1}/{len(samples)}] {elapsed_so_far:.0f}s elapsed, ~{eta:.0f}s remaining", flush=True)

    elapsed = time.time() - t0
    print(f"  Done in {elapsed:.1f}s ({errors} errors)")

    return np.array(y_true), np.array(y_pred), np.array(y_prob)


def print_metrics(name, y_true, y_pred, y_prob):
    print(f"\n{'-' * 60}")
    print(f"  {name}")
    print(f"{'-' * 60}")

    bal_acc = balanced_accuracy_score(y_true, y_pred)
    print(f"  Balanced Accuracy:  {bal_acc:.4f}  ({bal_acc*100:.1f}%)")

    try:
        roc = roc_auc_score(y_true, y_prob)
        print(f"  ROC-AUC:            {roc:.4f}  ({roc*100:.1f}%)")
    except ValueError:
        roc = float("nan")
        print(f"  ROC-AUC:            N/A (single class)")

    cm = confusion_matrix(y_true, y_pred)
    print(f"\n  Confusion Matrix:")
    print(f"                  Pred No-Foul   Pred Foul")
    print(f"  True No-Foul    {cm[0,0]:>8d}     {cm[0,1]:>8d}")
    print(f"  True Foul       {cm[1,0]:>8d}     {cm[1,1]:>8d}")

    print(f"\n  Classification Report:")
    report = classification_report(
        y_true, y_pred,
        target_names=["no_foul", "foul"],
        digits=4,
    )
    for line in report.split("\n"):
        print(f"  {line}")

    n_total = len(y_true)
    n_foul = y_true.sum()
    n_nofoul = n_total - n_foul
    print(f"\n  Evaluated: {n_total} actions ({n_foul} foul, {n_nofoul} no-foul)")

    return bal_acc, roc


def main():
    device = get_device()
    print(f"Device: {device}")

    # Load validation data
    samples = load_valid_annotations()
    n_foul = sum(s["binary_label"] for s in samples)
    n_nofoul = len(samples) - n_foul
    print(f"Validation set: {len(samples)} actions ({n_foul} foul, {n_nofoul} no-foul)")

    cache_dir = FOUL_ROOT / "outputs" / "compare_cache"
    os.makedirs(cache_dir, exist_ok=True)

    # Check for cached results
    vars_cache = cache_dir / "vars_preds.npz"
    ours_cache = cache_dir / "ours_preds.npz"

    if vars_cache.exists() and "--force" not in sys.argv:
        print("\nLoading cached VARS predictions")
        v = np.load(vars_cache)
        vars_true, vars_pred, vars_prob = v["y_true"], v["y_pred"], v["y_prob"]
    else:
        vars_true, vars_pred, vars_prob = evaluate_vars_baseline(samples, device)
        np.savez(vars_cache, y_true=vars_true, y_pred=vars_pred, y_prob=vars_prob)

    if ours_cache.exists() and "--force" not in sys.argv:
        print("Loading cached ensemble predictions")
        o = np.load(ours_cache)
        ours_true, ours_pred, ours_prob = o["y_true"], o["y_pred"], o["y_prob"]
    else:
        ours_true, ours_pred, ours_prob = evaluate_our_ensemble(samples, device)
        np.savez(ours_cache, y_true=ours_true, y_pred=ours_pred, y_prob=ours_prob)

    # Print comparison
    print("\n" + "=" * 60)
    print("  COMPARISON RESULTS")
    print("=" * 60)

    vars_bal, vars_roc = print_metrics("SoccerNet VARS Baseline", vars_true, vars_pred, vars_prob)
    ours_bal, ours_roc = print_metrics("Our V7c Ensemble (4 seeds)", ours_true, ours_pred, ours_prob)

    print(f"\n{'=' * 60}")
    print(f"  SUMMARY")
    print(f"{'=' * 60}")
    print(f"  {'Metric':<25} {'VARS Baseline':>15} {'Our Ensemble':>15} {'Delta':>10}")
    print(f"  {'-' * 65}")
    print(f"  {'Balanced Accuracy':<25} {vars_bal*100:>14.1f}% {ours_bal*100:>14.1f}% {(ours_bal-vars_bal)*100:>+9.1f}%")
    if not np.isnan(vars_roc) and not np.isnan(ours_roc):
        print(f"  {'ROC-AUC':<25} {vars_roc*100:>14.1f}% {ours_roc*100:>14.1f}% {(ours_roc-vars_roc)*100:>+9.1f}%")
    print(f"  {'Backbone':<25} {'MViTv2-S':>15} {'R(2+1)D-18':>15}")
    print(f"  {'Parameters':<25} {'~36M':>15} {'~395K head':>15}")
    print(f"{'=' * 60}")


if __name__ == "__main__":
    import io
    # Log to file for monitoring
    log_path = str(FOUL_ROOT / "outputs" / "compare_log.txt")
    os.makedirs(os.path.dirname(log_path), exist_ok=True)
    log_file = open(log_path, "w", encoding="utf-8", buffering=1)  # line-buffered

    class TeeWriter:
        def __init__(self, *streams):
            self.streams = streams
        def write(self, data):
            for s in self.streams:
                try:
                    s.write(data)
                    s.flush()
                except (UnicodeEncodeError, ValueError):
                    pass
        def flush(self):
            for s in self.streams:
                try:
                    s.flush()
                except ValueError:
                    pass

    sys.stdout = TeeWriter(sys.__stdout__, log_file)
    main()
    sys.stdout = sys.__stdout__
    log_file.close()
