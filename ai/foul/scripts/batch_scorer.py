"""
Batch Candidate-Clip Scorer for Foul Detector V7b.

Scans a folder of candidate incident clips, scores each with the locked
V7b model, and outputs ranked results as JSON and CSV.

Input folder conventions
========================
The scorer accepts two layouts:

1. **Flat mode** — each .mp4 file in the folder is one incident (single-view):
       input_folder/
           incident_001.mp4
           incident_002.mp4

2. **Grouped mode** — each subfolder is one incident with multiple view clips:
       input_folder/
           incident_001/
               clip_0.mp4
               clip_1.mp4
           incident_002/
               clip_0.mp4

   The scorer auto-detects grouped mode when the input folder contains
   subdirectories with video files inside.

Mixed layouts (some loose files + some subdirectories) are supported:
loose files become single-view incidents, subdirectories become multi-view.

Output
======
- ``<output_dir>/batch_results.json``  — full results array
- ``<output_dir>/batch_results.csv``   — tabular summary
- ``<output_dir>/batch_summary.txt``   — human-readable ranked list

Usage
=====
    cd ai/foul
    python -m scripts.batch_scorer --input path/to/clips
    python -m scripts.batch_scorer --input path/to/clips --output results/
    python -m scripts.batch_scorer --input path/to/clips --threshold 0.5
"""

from __future__ import annotations

import argparse
import csv
import json
import logging
import os
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional

import torch
import torch.nn as nn

# ── paths ──────────────────────────────────────────────────────────────
FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.config import load_config
from src.model_v7 import build_model_v7
from src.predict_v7 import _load_clip
from src.utils import get_device, get_logger

logger = get_logger(__name__)

# ── constants ──────────────────────────────────────────────────────────
VIDEO_EXTENSIONS = {".mp4", ".avi", ".mkv", ".mov", ".webm"}
DEFAULT_CONFIG = str(FOUL_ROOT / "configs" / "v7b_attn.yaml")
_MODELS_DIR = FOUL_ROOT.parent / "using_models" / "foul"
DEFAULT_CHECKPOINT = str(_MODELS_DIR / "v7c_best.pt")
DEFAULT_THRESHOLD = 0.5
MODEL_NAME = "v7c"
CONFIG_NAME = "v7b_attn.yaml"
CHECKPOINT_NAME = "v7c_best.pt"

# Ensemble seed checkpoints (averaged at inference for better accuracy)
ENSEMBLE_CHECKPOINTS = [
    str(_MODELS_DIR / "ensemble" / "seed_123_best.pt"),
    str(_MODELS_DIR / "ensemble" / "seed_3407_best.pt"),
    str(_MODELS_DIR / "ensemble" / "seed_7_best.pt"),
]


# ── discovery ──────────────────────────────────────────────────────────

def _is_video(p: Path) -> bool:
    return p.is_file() and p.suffix.lower() in VIDEO_EXTENSIONS


def discover_incidents(input_dir: Path) -> List[Dict]:
    """Scan input_dir and return a list of incident dicts.

    Each incident dict has:
        incident_id: str
        clip_paths: List[str]   (absolute paths)
        source: "file" | "folder"
    """
    incidents: List[Dict] = []

    # Collect loose video files (flat / single-view incidents)
    loose_files = sorted([f for f in input_dir.iterdir() if _is_video(f)])
    for f in loose_files:
        incidents.append({
            "incident_id": f.stem,
            "clip_paths": [str(f)],
            "source": "file",
        })

    # Collect subdirectories (grouped / multi-view incidents)
    subdirs = sorted([d for d in input_dir.iterdir() if d.is_dir()])
    for d in subdirs:
        clips = sorted([str(f) for f in d.iterdir() if _is_video(f)])
        if clips:
            incidents.append({
                "incident_id": d.name,
                "clip_paths": clips,
                "source": "folder",
            })

    return incidents


# ── model loading ──────────────────────────────────────────────────────

def _load_single_head(cfg, checkpoint_path: str, device: torch.device):
    """Load a single classifier head from a checkpoint."""
    head = build_model_v7(cfg).to(device)
    ckpt = torch.load(checkpoint_path, map_location=device, weights_only=False)
    head.load_state_dict(ckpt["model_state_dict"])
    head.eval()
    return head, ckpt


def load_models(config_path: str, checkpoint_path: str, device: torch.device):
    """Load backbone + classifier head(s) once for the whole batch.

    Automatically loads ensemble seed checkpoints if they exist on disk,
    averaging their predictions for better accuracy.
    """
    from torchvision.models.video import r2plus1d_18, R2Plus1D_18_Weights

    cfg = load_config(config_path)

    # Backbone (frozen)
    backbone = r2plus1d_18(weights=R2Plus1D_18_Weights.KINETICS400_V1)
    backbone.fc = nn.Identity()
    backbone.eval().to(device)
    for p in backbone.parameters():
        p.requires_grad = False

    # Primary classifier head
    head, ckpt = _load_single_head(cfg, checkpoint_path, device)

    # Try loading ensemble heads (seed variants)
    ensemble_heads: List[nn.Module] = [head]
    for ep in ENSEMBLE_CHECKPOINTS:
        if os.path.isfile(ep):
            try:
                eh, _ = _load_single_head(cfg, ep, device)
                ensemble_heads.append(eh)
            except Exception as e:
                logger.warning("Failed to load ensemble checkpoint %s: %s", ep, e)

    if len(ensemble_heads) > 1:
        logger.info("Ensemble mode: %d models loaded", len(ensemble_heads))

    ckpt_meta = {
        "epoch": ckpt.get("epoch"),
        "best_metric": ckpt.get("best_metric"),
        "ensemble_size": len(ensemble_heads),
    }

    return backbone, ensemble_heads, cfg, ckpt_meta


# ── scoring ────────────────────────────────────────────────────────────

@torch.no_grad()
def score_incident(
    backbone: nn.Module,
    head,
    cfg,
    clip_paths: List[str],
    device: torch.device,
    threshold: float,
) -> Dict:
    """Score a single incident (1–4 view clips).

    ``head`` may be a single nn.Module or a list of nn.Module for ensemble.

    Returns a result dict with prediction, probabilities, logit, status.
    """
    num_views = cfg.dataset.num_views
    clip_len = cfg.dataset.clip_len
    image_size = cfg.dataset.image_size
    feat_dim = cfg.model.backbone_feature_dim

    view_features = []
    errors = []

    for vp in clip_paths[:num_views]:
        try:
            clip_tensor = _load_clip(vp, clip_len, image_size).unsqueeze(0).to(device)
            feat = backbone(clip_tensor).squeeze(0)  # (512,)
            view_features.append(feat)
        except Exception as e:
            errors.append(f"{Path(vp).name}: {e}")

    if not view_features:
        return {
            "label": None,
            "prob_foul": None,
            "prob_no_foul": None,
            "logit": None,
            "num_views_used": 0,
            "status": "failed",
            "error": "; ".join(errors) if errors else "no valid clips",
        }

    # Pad to num_views
    while len(view_features) < num_views:
        view_features.append(torch.zeros(feat_dim, device=device))

    n_real = min(len(clip_paths), num_views, len(view_features))
    mask_list = [True] * n_real + [False] * (num_views - n_real)

    features = torch.stack(view_features).unsqueeze(0)  # (1, V, D)
    view_mask = torch.tensor([mask_list], dtype=torch.bool, device=device)

    # Ensemble: average sigmoid probabilities across all heads
    heads = head if isinstance(head, list) else [head]
    probs = []
    logits = []
    for h in heads:
        logit = h(features, view_mask=view_mask).squeeze()
        probs.append(torch.sigmoid(logit).item())
        logits.append(logit.item())
    prob = sum(probs) / len(probs)
    avg_logit = sum(logits) / len(logits)

    partial_errors = "; ".join(errors) if errors else None

    return {
        "label": "foul" if prob >= threshold else "no_foul",
        "prob_foul": round(prob, 6),
        "prob_no_foul": round(1.0 - prob, 6),
        "logit": round(avg_logit, 6),
        "num_views_used": n_real,
        "status": "ok" if not errors else "partial",
        "error": partial_errors,
    }


# ── output ─────────────────────────────────────────────────────────────

def write_json(results: List[Dict], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)


def write_csv(results: List[Dict], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if not results:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write("")
        return
    fieldnames = list(results[0].keys())
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in results:
            flat = {}
            for k, v in row.items():
                if isinstance(v, list):
                    flat[k] = "|".join(str(x) for x in v)
                else:
                    flat[k] = v
            writer.writerow(flat)


def write_summary(results: List[Dict], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("Foul Batch Scoring — Ranked Results\n")
        f.write("=" * 55 + "\n\n")
        scored = [r for r in results if r["status"] in ("ok", "partial")]
        failed = [r for r in results if r["status"] == "failed"]
        f.write(f"Total incidents: {len(results)}\n")
        f.write(f"Scored:          {len(scored)}\n")
        f.write(f"Failed:          {len(failed)}\n\n")
        if scored:
            f.write(f"{'Rank':<5} {'Incident':<30} {'Label':<10} {'P(foul)':<10} {'Views':<6} {'Status'}\n")
            f.write("-" * 75 + "\n")
            for i, r in enumerate(scored, 1):
                f.write(f"{i:<5} {r['incident_id']:<30} {r['label']:<10} {r['prob_foul']:<10.4f} {r['num_views_used']:<6} {r['status']}\n")
        if failed:
            f.write(f"\nFailed incidents:\n")
            for r in failed:
                f.write(f"  {r['incident_id']}: {r['error']}\n")


# ── main ───────────────────────────────────────────────────────────────

def run_batch(
    input_dir: str,
    output_dir: str,
    config_path: str = DEFAULT_CONFIG,
    checkpoint_path: str = DEFAULT_CHECKPOINT,
    threshold: float = DEFAULT_THRESHOLD,
) -> List[Dict]:
    """Run batch scoring on all incidents in input_dir.

    Returns the list of result dicts (also written to files).
    """
    input_path = Path(input_dir)
    if not input_path.is_dir():
        logger.error("Input directory does not exist: %s", input_dir)
        return []

    # Discover incidents
    incidents = discover_incidents(input_path)
    if not incidents:
        logger.warning("No video clips found in %s", input_dir)
        empty_results: List[Dict] = []
        write_json(empty_results, os.path.join(output_dir, "batch_results.json"))
        write_csv(empty_results, os.path.join(output_dir, "batch_results.csv"))
        write_summary(empty_results, os.path.join(output_dir, "batch_summary.txt"))
        logger.info("Empty result files written to %s", output_dir)
        return empty_results

    logger.info("Found %d incidents in %s", len(incidents), input_dir)

    # Load models once
    device = get_device()
    logger.info("Loading V7b model on %s ...", device)
    t0 = time.time()
    backbone, head, cfg, ckpt_meta = load_models(config_path, checkpoint_path, device)
    logger.info("Models loaded in %.1fs", time.time() - t0)

    # Resolve checkpoint name for output records
    ckpt_basename = Path(checkpoint_path).name

    # Score all incidents
    results: List[Dict] = []
    t_start = time.time()
    for i, inc in enumerate(incidents):
        t_inc = time.time()
        score = score_incident(backbone, head, cfg, inc["clip_paths"], device, threshold)
        elapsed = time.time() - t_inc

        record = {
            "incident_id": inc["incident_id"],
            "clip_paths": inc["clip_paths"],
            **score,
            "threshold": threshold,
            "model": MODEL_NAME,
            "config": CONFIG_NAME,
            "checkpoint": ckpt_basename,
            "inference_time_s": round(elapsed, 3),
        }
        results.append(record)

        status_char = "OK" if score["status"] == "ok" else score["status"].upper()
        prob_str = f"{score['prob_foul']:.4f}" if score["prob_foul"] is not None else "N/A"
        # Emit structured progress for backend consumption
        print(f"PROGRESS:scoring:{i + 1}:{len(incidents)}:Scoring incident {i + 1}/{len(incidents)}", flush=True)

        logger.info(
            "[%d/%d] %s  prob=%-8s label=%-8s views=%s  %.2fs  %s",
            i + 1, len(incidents), inc["incident_id"],
            prob_str,
            score.get("label", "N/A"),
            score.get("num_views_used", 0),
            elapsed,
            status_char,
        )

    total_time = time.time() - t_start
    logger.info("Batch complete: %d incidents in %.1fs (%.2f incidents/s)",
                len(results), total_time, len(results) / max(total_time, 0.01))

    # Sort by foul probability descending (failed items go to the end)
    results.sort(key=lambda r: r["prob_foul"] if r["prob_foul"] is not None else -1.0, reverse=True)

    # Write outputs
    json_path = os.path.join(output_dir, "batch_results.json")
    csv_path = os.path.join(output_dir, "batch_results.csv")
    summary_path = os.path.join(output_dir, "batch_summary.txt")

    write_json(results, json_path)
    write_csv(results, csv_path)
    write_summary(results, summary_path)

    logger.info("Results written to:")
    logger.info("  JSON:    %s", json_path)
    logger.info("  CSV:     %s", csv_path)
    logger.info("  Summary: %s", summary_path)

    return results


def main():
    parser = argparse.ArgumentParser(
        description="Batch Candidate-Clip Scorer — V7b Foul Detector",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Input folder conventions:
  Flat:    folder/ contains .mp4 files (one clip = one incident)
  Grouped: folder/ contains subfolders, each with .mp4 view clips

Examples:
  python -m scripts.batch_scorer --input candidate_clips/
  python -m scripts.batch_scorer --input candidate_clips/ --output my_results/
  python -m scripts.batch_scorer --input candidate_clips/ --threshold 0.5
        """,
    )
    parser.add_argument("--input", type=str, required=True,
                        help="Path to folder containing candidate clips or incident subfolders")
    parser.add_argument("--output", type=str, default=None,
                        help="Output directory for results (default: outputs_v7/batch_results/)")
    parser.add_argument("--config", type=str, default=DEFAULT_CONFIG,
                        help=f"Config YAML path (default: {CONFIG_NAME})")
    parser.add_argument("--checkpoint", type=str, default=DEFAULT_CHECKPOINT,
                        help=f"Checkpoint path (default: {CHECKPOINT_NAME})")
    parser.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD,
                        help=f"Classification threshold (default: {DEFAULT_THRESHOLD})")
    args = parser.parse_args()

    output_dir = args.output or str(FOUL_ROOT / "outputs_v7" / "batch_results")

    results = run_batch(
        input_dir=args.input,
        output_dir=output_dir,
        config_path=args.config,
        checkpoint_path=args.checkpoint,
        threshold=args.threshold,
    )

    # Print brief summary to stdout
    scored = [r for r in results if r["status"] in ("ok", "partial")]
    failed = [r for r in results if r["status"] == "failed"]
    fouls = [r for r in scored if r["label"] == "foul"]

    print(f"\n{'='*55}")
    print(f"  Batch Scoring Complete")
    print(f"{'='*55}")
    print(f"  Incidents scanned:  {len(results)}")
    print(f"  Successfully scored: {len(scored)}")
    print(f"  Failed:              {len(failed)}")
    print(f"  Predicted fouls:     {len(fouls)}")
    print(f"  Threshold:           {args.threshold}")
    if scored:
        probs = [r["prob_foul"] for r in scored]
        print(f"  Prob range:          [{min(probs):.4f}, {max(probs):.4f}]")
    print(f"{'='*55}")


if __name__ == "__main__":
    main()
