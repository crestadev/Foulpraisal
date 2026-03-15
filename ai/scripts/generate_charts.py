import json
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np


SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
RESULTS_DIR = AI_ROOT / "outputs" / "soccernet_results"
CHARTS_DIR = RESULTS_DIR / "charts"
ARTIFACTS_DIR = RESULTS_DIR / "ARTIFACTS"

plt.style.use("seaborn-v0_8-whitegrid")


def load_json(path: Path):
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def as_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def clean_rows(rows, keys):
    out = []
    for r in rows or []:
        parsed = {k: as_float(r.get(k)) for k in keys}
        if all(parsed[k] is not None for k in keys):
            merged = dict(r)
            merged.update(parsed)
            out.append(merged)
    return out


def chart_metrics_with_idsw(rows, title, out_name):
    if not rows:
        return None
    names = [r.get("tracker_name", r.get("name", "unknown")) for r in rows]
    x = np.arange(len(names))
    width = 0.25

    fig, ax1 = plt.subplots(figsize=(12, 6))
    ax1.bar(x - width, [r["HOTA"] for r in rows], width, label="HOTA")
    ax1.bar(x, [r["IDF1"] for r in rows], width, label="IDF1")
    ax1.bar(x + width, [r["MOTA"] for r in rows], width, label="MOTA")
    ax1.set_ylabel("Score")
    ax1.set_xticks(x)
    ax1.set_xticklabels(names, rotation=20, ha="right")
    ax1.legend(loc="upper left")

    ax2 = ax1.twinx()
    ax2.plot(x, [r["IDSW"] for r in rows], "o-", color="crimson", label="IDSW")
    ax2.set_ylabel("ID Switches")
    ax2.legend(loc="upper right")
    ax1.set_title(title)

    fig.tight_layout()
    out = CHARTS_DIR / out_name
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def chart_raw_post_sweep(raw_rows, post_rows, ft_rows=None, ft_post_rows=None):
    raw = sorted(clean_rows(raw_rows, ["w_app", "HOTA", "IDF1", "MOTA", "IDSW"]), key=lambda r: r["w_app"])
    post = sorted(clean_rows(post_rows, ["w_app", "HOTA", "IDF1", "MOTA", "IDSW"]), key=lambda r: r["w_app"])
    ft = sorted(clean_rows(ft_rows or [], ["w_app", "HOTA", "IDF1", "MOTA", "IDSW"]), key=lambda r: r["w_app"])
    ft_post = sorted(clean_rows(ft_post_rows or [], ["w_app", "HOTA", "IDF1", "MOTA", "IDSW"]), key=lambda r: r["w_app"])
    if not raw:
        return None

    xr = [r["w_app"] for r in raw]
    xp = [r["w_app"] for r in post] if post else []
    xf = [r["w_app"] for r in ft] if ft else []
    xfp = [r["w_app"] for r in ft_post] if ft_post else []

    fig, axes = plt.subplots(2, 2, figsize=(13, 9))

    for ax, metric, title in [
        (axes[0, 0], "HOTA", "HOTA vs w_app"),
        (axes[0, 1], "IDF1", "IDF1 vs w_app"),
        (axes[1, 0], "MOTA", "MOTA vs w_app"),
        (axes[1, 1], "IDSW", "IDSW vs w_app"),
    ]:
        ax.plot(xr, [r[metric] for r in raw], "o-", label="raw (pretrained)")
        if post:
            ax.plot(xp, [r[metric] for r in post], "s--", label="post (pretrained)")
        if ft:
            ax.plot(xf, [r[metric] for r in ft], "^-", label="fine-tuned", linewidth=2)
        if ft_post:
            ax.plot(xfp, [r[metric] for r in ft_post], "D--", label="FT + post")
        ax.set_title(title)
        ax.set_xlabel("w_app")
        ax.legend(fontsize=8)

    fig.tight_layout()
    out = CHARTS_DIR / "deepreid_all_sweep.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def chart_deepreid_delta(delta_rows):
    rows = clean_rows(delta_rows, ["dHOTA", "dIDF1", "dMOTA", "dIDSW"])
    if not rows:
        return None

    names = [r.get("tracker", "unknown") for r in rows]
    x = np.arange(len(names))
    width = 0.25

    fig, ax1 = plt.subplots(figsize=(12, 6))
    ax1.bar(x - width, [r["dHOTA"] for r in rows], width, label="dHOTA")
    ax1.bar(x, [r["dIDF1"] for r in rows], width, label="dIDF1")
    ax1.bar(x + width, [r["dMOTA"] for r in rows], width, label="dMOTA")
    ax1.axhline(0, color="black", linewidth=1)
    ax1.set_ylabel("Score delta (post - raw)")
    ax1.set_xticks(x)
    ax1.set_xticklabels(names, rotation=20, ha="right")
    ax1.legend(loc="upper left")

    ax2 = ax1.twinx()
    ax2.plot(x, [r["dIDSW"] for r in rows], "o-", color="crimson", label="dIDSW")
    ax2.set_ylabel("IDSW delta (post - raw)")
    ax2.legend(loc="upper right")
    ax1.set_title("DeepReID Post - Raw Delta")

    fig.tight_layout()
    out = CHARTS_DIR / "deepreid_post_minus_raw_delta.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def chart_ft_vs_pretrained(ft_delta_rows):
    """Show the fine-tuning uplift: FT minus pretrained raw for each weight config."""
    rows = clean_rows(ft_delta_rows, ["dHOTA", "dIDF1", "dMOTA", "dIDSW"])
    if not rows:
        return None

    names = [r.get("tracker", "unknown").replace("deepreid_", "").replace("_ft", "") for r in rows]
    x = np.arange(len(names))
    width = 0.2

    fig, ax1 = plt.subplots(figsize=(12, 6))
    bars1 = ax1.bar(x - width, [r["dHOTA"] for r in rows], width, label="dHOTA", color="#2196F3")
    bars2 = ax1.bar(x, [r["dIDF1"] for r in rows], width, label="dIDF1", color="#4CAF50")
    bars3 = ax1.bar(x + width, [r["dMOTA"] for r in rows], width, label="dMOTA", color="#FF9800")
    ax1.axhline(0, color="black", linewidth=1)
    ax1.set_ylabel("Score improvement (FT - Pretrained)")
    ax1.set_xticks(x)
    ax1.set_xticklabels(names, rotation=20, ha="right")
    ax1.legend(loc="upper left")

    # Add value labels on HOTA bars
    for bar in bars1:
        h = bar.get_height()
        ax1.annotate(f"+{h:.2f}", xy=(bar.get_x() + bar.get_width()/2, h),
                     xytext=(0, 3), textcoords="offset points", ha="center", va="bottom", fontsize=8)

    ax2 = ax1.twinx()
    ax2.plot(x, [r["dIDSW"] for r in rows], "o-", color="crimson", linewidth=2, markersize=8, label="dIDSW")
    ax2.set_ylabel("IDSW reduction (negative = better)")
    ax2.legend(loc="upper right")
    ax1.set_title("Fine-Tuning Improvement over Pretrained (per weight config)")

    fig.tight_layout()
    out = CHARTS_DIR / "ft_vs_pretrained_delta.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def chart_algo_comparison(prod):
    candidates = [
        ("HSV raw", prod.get("hsv_baseline_full")),
        ("HSV post", prod.get("hsv_baseline_full_post")),
        ("DeepReID raw (best)", prod.get("deepreid_raw_best_hota")),
        ("DeepReID post (best)", prod.get("deepreid_post_best_hota")),
        ("DeepReID FT (best)", prod.get("deepreid_ft_best_hota")),
        ("DeepReID FT+post (best)", prod.get("deepreid_ft_post_best_hota")),
    ]
    rows = []
    for name, rec in candidates:
        if not rec:
            continue
        h = as_float(rec.get("HOTA"))
        i = as_float(rec.get("IDF1"))
        m = as_float(rec.get("MOTA"))
        s = as_float(rec.get("IDSW"))
        if None in (h, i, m, s):
            continue
        rows.append({"name": name, "HOTA": h, "IDF1": i, "MOTA": m, "IDSW": s})

    if not rows:
        return None

    x = np.arange(len(rows))
    width = 0.25
    fig, ax1 = plt.subplots(figsize=(13, 6))
    ax1.bar(x - width, [r["HOTA"] for r in rows], width, label="HOTA")
    ax1.bar(x, [r["IDF1"] for r in rows], width, label="IDF1")
    ax1.bar(x + width, [r["MOTA"] for r in rows], width, label="MOTA")
    ax1.set_xticks(x)
    ax1.set_xticklabels([r["name"] for r in rows], rotation=20, ha="right")
    ax1.set_ylabel("Score")
    ax1.legend(loc="upper left")

    ax2 = ax1.twinx()
    ax2.plot(x, [r["IDSW"] for r in rows], "o-", color="crimson", label="IDSW")
    ax2.set_ylabel("ID Switches")
    ax2.legend(loc="upper right")
    ax1.set_title("Algorithm Comparison (Best Configs)")

    fig.tight_layout()
    out = CHARTS_DIR / "algo_comparison_best_configs.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def chart_idsw_hota_scatter(prod):
    points = []
    for r in prod.get("deepreid_raw", []):
        h = as_float(r.get("HOTA"))
        s = as_float(r.get("IDSW"))
        if h is not None and s is not None:
            points.append(("DeepReID raw", s, h))
    for r in prod.get("deepreid_post", []):
        h = as_float(r.get("HOTA"))
        s = as_float(r.get("IDSW"))
        if h is not None and s is not None:
            points.append(("DeepReID post", s, h))
    for r in prod.get("deepreid_ft", []):
        h = as_float(r.get("HOTA"))
        s = as_float(r.get("IDSW"))
        if h is not None and s is not None:
            points.append(("DeepReID FT", s, h))
    for r in prod.get("deepreid_ft_post", []):
        h = as_float(r.get("HOTA"))
        s = as_float(r.get("IDSW"))
        if h is not None and s is not None:
            points.append(("DeepReID FT+post", s, h))

    for name, key in [("HSV raw", "hsv_baseline_full"), ("HSV post", "hsv_baseline_full_post")]:
        rec = prod.get(key) or {}
        h = as_float(rec.get("HOTA"))
        s = as_float(rec.get("IDSW"))
        if h is not None and s is not None:
            points.append((name, s, h))

    if not points:
        return None

    fig, ax = plt.subplots(figsize=(10, 6))
    groups = {}
    for label, x, y in points:
        groups.setdefault(label, {"x": [], "y": []})
        groups[label]["x"].append(x)
        groups[label]["y"].append(y)

    colors = {
        "DeepReID raw": "tab:blue",
        "DeepReID post": "tab:green",
        "DeepReID FT": "tab:purple",
        "DeepReID FT+post": "tab:cyan",
        "HSV raw": "tab:orange",
        "HSV post": "tab:red",
    }
    for label, vals in groups.items():
        ax.scatter(vals["x"], vals["y"], label=label, s=60, color=colors.get(label))

    ax.set_xlabel("IDSW (lower is better)")
    ax.set_ylabel("HOTA (higher is better)")
    ax.set_title("IDSW vs HOTA Tradeoff")
    ax.legend()
    ax.grid(True, alpha=0.3)

    fig.tight_layout()
    out = CHARTS_DIR / "algo_idsw_vs_hota_scatter.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def chart_gating_if_available():
    gating = load_json(RESULTS_DIR / "gating_sweep_results.json")
    rows = clean_rows(gating if isinstance(gating, list) else [], ["app_thresh", "HOTA", "IDF1", "IDSW"])
    if not rows:
        return None
    rows = sorted(rows, key=lambda r: r["app_thresh"])

    x = [r["app_thresh"] for r in rows]
    fig, axes = plt.subplots(1, 2, figsize=(12, 5))
    axes[0].plot(x, [r["HOTA"] for r in rows], "o-", label="HOTA")
    axes[0].plot(x, [r["IDF1"] for r in rows], "s-", label="IDF1")
    axes[0].set_xlabel("Appearance Threshold")
    axes[0].set_ylabel("Score")
    axes[0].set_title("Gating Threshold vs Score")
    axes[0].legend()

    axes[1].plot(x, [r["IDSW"] for r in rows], "o-", color="crimson")
    axes[1].set_xlabel("Appearance Threshold")
    axes[1].set_ylabel("ID Switches")
    axes[1].set_title("Gating Threshold vs IDSW")

    fig.tight_layout()
    out = CHARTS_DIR / "gating_sweep.png"
    fig.savefig(out, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return out


def main():
    CHARTS_DIR.mkdir(parents=True, exist_ok=True)
    outputs = []

    prod = load_json(ARTIFACTS_DIR / "PROD_METRICS.json")
    if isinstance(prod, dict):
        raw = clean_rows(prod.get("deepreid_raw", []), ["HOTA", "IDF1", "MOTA", "IDSW"])
        post = clean_rows(prod.get("deepreid_post", []), ["HOTA", "IDF1", "MOTA", "IDSW"])
        ft = clean_rows(prod.get("deepreid_ft", []), ["HOTA", "IDF1", "MOTA", "IDSW"])
        ft_post = clean_rows(prod.get("deepreid_ft_post", []), ["HOTA", "IDF1", "MOTA", "IDSW"])

        out = chart_metrics_with_idsw(raw, "DeepReID Raw Config Comparison (Pretrained)", "deepreid_comparison.png")
        if out:
            outputs.append(out)
        out = chart_metrics_with_idsw(post, "DeepReID Postprocessed Config Comparison (Pretrained)", "deepreid_post_comparison.png")
        if out:
            outputs.append(out)
        out = chart_metrics_with_idsw(ft, "DeepReID Fine-Tuned Config Comparison", "deepreid_ft_comparison.png")
        if out:
            outputs.append(out)
        out = chart_metrics_with_idsw(ft_post, "DeepReID FT Postprocessed Config Comparison", "deepreid_ft_post_comparison.png")
        if out:
            outputs.append(out)
        out = chart_raw_post_sweep(
            prod.get("deepreid_raw", []),
            prod.get("deepreid_post", []),
            prod.get("deepreid_ft", []),
            prod.get("deepreid_ft_post", []),
        )
        if out:
            outputs.append(out)
        out = chart_deepreid_delta(prod.get("deepreid_post_minus_raw", []))
        if out:
            outputs.append(out)
        out = chart_ft_vs_pretrained(prod.get("deepreid_ft_minus_raw", []))
        if out:
            outputs.append(out)
        out = chart_algo_comparison(prod)
        if out:
            outputs.append(out)
        out = chart_idsw_hota_scatter(prod)
        if out:
            outputs.append(out)

    out = chart_gating_if_available()
    if out:
        outputs.append(out)

    if outputs:
        print("Generated charts:")
        for p in outputs:
            print(f"  - {p}")
    else:
        print("No charts generated. Ensure ARTIFACTS/PROD_METRICS.json exists.")


if __name__ == "__main__":
    main()
