"""
Collect Metrics – Assemble PROD_METRICS.json automatically.

Scans all tracker result folders under outputs/soccernet_results/ for
pedestrian_summary.txt files produced by TrackEval, and builds the
structured PROD_METRICS.json consumed by generate_charts.py.

Usage:
    python scripts/collect_metrics.py [--base-dir PATH]

The output is written to:
    outputs/soccernet_results/ARTIFACTS/PROD_METRICS.json
    outputs/soccernet_results/ARTIFACTS/PROD_METRICS_SUMMARY.md
"""

import argparse
import json
import re
from datetime import datetime
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
DEFAULT_BASE = AI_ROOT / "outputs" / "soccernet_results"

# Regex to match deepreid weight-sweep folders like deepreid_w60_40
DEEPREID_RE = re.compile(r"^deepreid_w(\d+)_(\d+)$")
DEEPREID_POST_RE = re.compile(r"^deepreid_w(\d+)_(\d+)_post$")
DEEPREID_FT_RE = re.compile(r"^deepreid_w(\d+)_(\d+)_ft$")
DEEPREID_FT_POST_RE = re.compile(r"^deepreid_w(\d+)_(\d+)_ft_post$")


def parse_summary(summary_path: Path) -> dict:
    """Parse a TrackEval pedestrian_summary.txt into a dict of floats."""
    if not summary_path.is_file():
        return {}
    lines = summary_path.read_text(encoding="utf-8").splitlines()
    if len(lines) < 2:
        return {}
    header = lines[0].strip().split()
    values = lines[1].strip().split()
    metrics = {}
    for key, val in zip(header, values):
        try:
            metrics[key] = float(val)
        except ValueError:
            metrics[key] = val
    return metrics


def pick_key_metrics(metrics: dict) -> dict:
    """Extract the four key metrics we display everywhere."""
    return {
        "HOTA": metrics.get("HOTA", 0.0),
        "IDF1": metrics.get("IDF1", 0.0),
        "MOTA": metrics.get("MOTA", 0.0),
        "IDSW": metrics.get("IDSW", 0.0),
    }


def discover_trackers(base_dir: Path):
    """Find all tracker result folders that contain pedestrian_summary.txt."""
    results = {}
    for d in sorted(base_dir.iterdir()):
        if not d.is_dir():
            continue
        summary = d / "pedestrian_summary.txt"
        if summary.is_file():
            results[d.name] = parse_summary(summary)
    return results


def build_prod_metrics(base_dir: Path) -> dict:
    """Build the full PROD_METRICS structure from discovered results."""
    all_trackers = discover_trackers(base_dir)
    if not all_trackers:
        print("No pedestrian_summary.txt files found.")
        return {}

    prod = {"generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S")}

    # --- HSV baselines ---
    for name in ["hsv_baseline_full", "hsv_baseline"]:
        if name in all_trackers:
            prod[name] = {"tracker_name": name, **pick_key_metrics(all_trackers[name])}
    for name in ["hsv_baseline_full_post", "hsv_baseline_post"]:
        if name in all_trackers:
            prod[name] = {"tracker_name": name, **pick_key_metrics(all_trackers[name])}

    # --- DeepReID sweep (raw) ---
    raw_list = []
    for name, metrics in all_trackers.items():
        m = DEEPREID_RE.match(name)
        if m:
            w_iou_pct, w_app_pct = int(m.group(1)), int(m.group(2))
            raw_list.append({
                "tracker_name": name,
                "name": name,
                "w_iou": w_iou_pct / 100.0,
                "w_app": w_app_pct / 100.0,
                **pick_key_metrics(metrics),
            })
    raw_list.sort(key=lambda x: x["w_app"])

    # --- DeepReID sweep (post) ---
    post_list = []
    for name, metrics in all_trackers.items():
        m = DEEPREID_POST_RE.match(name)
        if m:
            w_iou_pct, w_app_pct = int(m.group(1)), int(m.group(2))
            raw_name = f"deepreid_w{w_iou_pct}_{w_app_pct}"
            post_list.append({
                "tracker_name": name,
                "name": raw_name,
                "w_iou": w_iou_pct / 100.0,
                "w_app": w_app_pct / 100.0,
                **pick_key_metrics(metrics),
            })
    post_list.sort(key=lambda x: x["w_app"])

    if raw_list:
        prod["deepreid_raw"] = raw_list
    if post_list:
        prod["deepreid_post"] = post_list

    # --- DeepReID fine-tuned sweep ---
    ft_list = []
    for name, metrics in all_trackers.items():
        m = DEEPREID_FT_RE.match(name)
        if m:
            w_iou_pct, w_app_pct = int(m.group(1)), int(m.group(2))
            ft_list.append({
                "tracker_name": name,
                "name": name,
                "w_iou": w_iou_pct / 100.0,
                "w_app": w_app_pct / 100.0,
                **pick_key_metrics(metrics),
            })
    ft_list.sort(key=lambda x: x["w_app"])

    # --- DeepReID fine-tuned postprocessed ---
    ft_post_list = []
    for name, metrics in all_trackers.items():
        m = DEEPREID_FT_POST_RE.match(name)
        if m:
            w_iou_pct, w_app_pct = int(m.group(1)), int(m.group(2))
            ft_name = f"deepreid_w{w_iou_pct}_{w_app_pct}_ft"
            ft_post_list.append({
                "tracker_name": name,
                "name": ft_name,
                "w_iou": w_iou_pct / 100.0,
                "w_app": w_app_pct / 100.0,
                **pick_key_metrics(metrics),
            })
    ft_post_list.sort(key=lambda x: x["w_app"])

    if ft_list:
        prod["deepreid_ft"] = ft_list
    if ft_post_list:
        prod["deepreid_ft_post"] = ft_post_list

    # --- Best configs ---
    if raw_list:
        prod["deepreid_raw_best_hota"] = max(raw_list, key=lambda x: x["HOTA"])
        prod["deepreid_raw_best_idsw"] = min(raw_list, key=lambda x: x["IDSW"])
    if post_list:
        prod["deepreid_post_best_hota"] = max(post_list, key=lambda x: x["HOTA"])
        prod["deepreid_post_best_idsw"] = min(post_list, key=lambda x: x["IDSW"])
    if ft_list:
        prod["deepreid_ft_best_hota"] = max(ft_list, key=lambda x: x["HOTA"])
        prod["deepreid_ft_best_idsw"] = min(ft_list, key=lambda x: x["IDSW"])
    if ft_post_list:
        prod["deepreid_ft_post_best_hota"] = max(ft_post_list, key=lambda x: x["HOTA"])
        prod["deepreid_ft_post_best_idsw"] = min(ft_post_list, key=lambda x: x["IDSW"])

    # --- Fine-tuned vs Raw deltas ---
    if raw_list and ft_list:
        raw_by_weight = {(r["w_iou"], r["w_app"]): r for r in raw_list}
        ft_deltas = []
        for f in ft_list:
            r = raw_by_weight.get((f["w_iou"], f["w_app"]))
            if r:
                ft_deltas.append({
                    "tracker": f["tracker_name"],
                    "dHOTA": round(f["HOTA"] - r["HOTA"], 3),
                    "dIDF1": round(f["IDF1"] - r["IDF1"], 3),
                    "dMOTA": round(f["MOTA"] - r["MOTA"], 3),
                    "dIDSW": round(f["IDSW"] - r["IDSW"], 1),
                })
        if ft_deltas:
            prod["deepreid_ft_minus_raw"] = ft_deltas

    # --- FT Post minus FT deltas ---
    if ft_list and ft_post_list:
        ft_by_name = {f["name"]: f for f in ft_list}
        ft_post_deltas = []
        for p in ft_post_list:
            f = ft_by_name.get(p["name"])
            if f:
                ft_post_deltas.append({
                    "tracker": p["name"],
                    "dHOTA": round(p["HOTA"] - f["HOTA"], 3),
                    "dIDF1": round(p["IDF1"] - f["IDF1"], 3),
                    "dMOTA": round(p["MOTA"] - f["MOTA"], 3),
                    "dIDSW": round(p["IDSW"] - f["IDSW"], 1),
                })
        if ft_post_deltas:
            prod["deepreid_ft_post_minus_ft"] = ft_post_deltas

    # --- Post minus Raw deltas ---
    if raw_list and post_list:
        raw_by_name = {r["name"]: r for r in raw_list}
        deltas = []
        for p in post_list:
            r = raw_by_name.get(p["name"])
            if r:
                deltas.append({
                    "tracker": p["name"],
                    "dHOTA": round(p["HOTA"] - r["HOTA"], 3),
                    "dIDF1": round(p["IDF1"] - r["IDF1"], 3),
                    "dMOTA": round(p["MOTA"] - r["MOTA"], 3),
                    "dIDSW": round(p["IDSW"] - r["IDSW"], 1),
                })
        if deltas:
            prod["deepreid_post_minus_raw"] = deltas

    return prod


def generate_summary_md(prod: dict) -> str:
    """Generate a Markdown summary from the prod metrics dict."""
    lines = [
        "# Production Metrics Summary",
        "",
        f"Generated: {prod.get('generated_at', 'N/A')}",
        "",
    ]

    # HSV sections
    for key, title in [
        ("hsv_baseline_full", "HSV Baseline (Full)"),
        ("hsv_baseline", "HSV Baseline"),
        ("hsv_baseline_full_post", "HSV Baseline Postprocessed (Full)"),
        ("hsv_baseline_post", "HSV Baseline Postprocessed"),
    ]:
        if key in prod:
            m = prod[key]
            lines += [
                f"## {title}",
                f"- Tracker: `{m['tracker_name']}`",
                f"- HOTA: {m['HOTA']}",
                f"- IDF1: {m['IDF1']}",
                f"- MOTA: {m['MOTA']}",
                f"- IDSW: {m['IDSW']}",
                "",
            ]

    # DeepReID tables
    for key, title in [
        ("deepreid_raw", "DeepReID Raw Sweep (Pretrained)"),
        ("deepreid_post", "DeepReID Postprocessed Sweep (Pretrained)"),
        ("deepreid_ft", "DeepReID Fine-Tuned Sweep"),
        ("deepreid_ft_post", "DeepReID Fine-Tuned Postprocessed Sweep"),
    ]:
        if key in prod:
            rows = prod[key]
            lines += [
                f"## {title}",
                "| tracker | w_iou | w_app | HOTA | IDF1 | MOTA | IDSW |",
                "|---|---:|---:|---:|---:|---:|---:|",
            ]
            for r in sorted(rows, key=lambda x: -x["HOTA"]):
                lines.append(
                    f"| {r['tracker_name']} | {r['w_iou']} | {r['w_app']} "
                    f"| {r['HOTA']} | {r['IDF1']} | {r['MOTA']} | {r['IDSW']} |"
                )
            lines.append("")

    # Deltas
    for delta_key, delta_title in [
        ("deepreid_post_minus_raw", "DeepReID Post - Raw Delta"),
        ("deepreid_ft_minus_raw", "DeepReID Fine-Tuned - Raw Delta"),
        ("deepreid_ft_post_minus_ft", "DeepReID FT Post - FT Delta"),
    ]:
      if delta_key in prod:
        lines += [
            f"## {delta_title}",
            "| tracker | dHOTA | dIDF1 | dMOTA | dIDSW |",
            "|---|---:|---:|---:|---:|",
        ]
        for d in prod[delta_key]:
            lines.append(
                f"| {d['tracker']} | {d['dHOTA']} | {d['dIDF1']} "
                f"| {d['dMOTA']} | {d['dIDSW']} |"
            )
        lines.append("")

    # Best configs
    for key, label in [
        ("deepreid_raw_best_hota", "Raw best HOTA"),
        ("deepreid_raw_best_idsw", "Raw best IDSW"),
        ("deepreid_post_best_hota", "Post best HOTA"),
        ("deepreid_post_best_idsw", "Post best IDSW"),
        ("deepreid_ft_best_hota", "FT best HOTA"),
        ("deepreid_ft_best_idsw", "FT best IDSW"),
        ("deepreid_ft_post_best_hota", "FT Post best HOTA"),
        ("deepreid_ft_post_best_idsw", "FT Post best IDSW"),
    ]:
        if key in prod:
            m = prod[key]
            metric_val = m["HOTA"] if "hota" in key else m["IDSW"]
            lines.append(f"- {label}: `{m['tracker_name']}` ({metric_val})")

    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description="Assemble PROD_METRICS.json from TrackEval results.")
    parser.add_argument("--base-dir", default=str(DEFAULT_BASE),
                        help="Root folder containing tracker result folders.")
    args = parser.parse_args()

    base_dir = Path(args.base_dir)
    if not base_dir.is_dir():
        raise SystemExit(f"Base directory not found: {base_dir}")

    print(f"Scanning: {base_dir}")
    prod = build_prod_metrics(base_dir)
    if not prod:
        raise SystemExit("No metrics found — nothing to write.")

    # Count what we found
    n_trackers = sum(1 for d in base_dir.iterdir()
                     if d.is_dir() and (d / "pedestrian_summary.txt").is_file())
    print(f"Found {n_trackers} evaluated trackers")

    artifacts_dir = base_dir / "ARTIFACTS"
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    # Write JSON
    json_path = artifacts_dir / "PROD_METRICS.json"
    json_path.write_text(json.dumps(prod, indent=2), encoding="utf-8")
    print(f"Wrote: {json_path}")

    # Write Markdown summary
    md_path = artifacts_dir / "PROD_METRICS_SUMMARY.md"
    md_text = generate_summary_md(prod)
    md_path.write_text(md_text, encoding="utf-8")
    print(f"Wrote: {md_path}")


if __name__ == "__main__":
    main()
