"""
Generate publication-quality comparison charts:
  SoccerNet VARS Baseline vs Our V7c Ensemble

Outputs saved to ai/foul/outputs/charts/
"""
import os
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np

OUT_DIR = Path(__file__).resolve().parent.parent / "outputs" / "charts"
os.makedirs(OUT_DIR, exist_ok=True)

# ── Data ────────────────────────────────────────────────────────────────
models = ["SoccerNet VARS\nBaseline", "Our V7c\nEnsemble"]
colors = ["#6C757D", "#0D6EFD"]  # grey vs blue

# Metrics from the comparison run
bal_acc   = [53.68, 68.95]
roc_auc   = [56.22, 70.81]

# Confusion matrix data
#                   Pred NF  Pred F
vars_cm = np.array([[9, 23],
                     [60, 229]])
ours_cm = np.array([[19, 12],
                     [62, 203]])

# Per-class metrics
vars_precision = [0.1304, 0.9087]
vars_recall    = [0.2812, 0.7924]
vars_f1        = [0.1782, 0.8466]

ours_precision = [0.2346, 0.9442]
ours_recall    = [0.6129, 0.7660]
ours_f1        = [0.3393, 0.8458]

classes = ["No-Foul", "Foul"]

# Model specs
param_counts = [36_000_000, 395_777]
inference_ms = [3800, 4]  # approx per action

plt.rcParams.update({
    "font.family": "sans-serif",
    "font.size": 12,
    "axes.titlesize": 14,
    "axes.titleweight": "bold",
    "figure.dpi": 200,
})


# =====================================================================
# Chart 1: Main metrics bar chart
# =====================================================================
def chart_main_metrics():
    fig, ax = plt.subplots(figsize=(8, 5))

    x = np.arange(2)
    w = 0.32

    bars1 = ax.bar(x - w/2, bal_acc, w, label="Balanced Accuracy (%)",
                   color=colors, edgecolor="white", linewidth=1.2, alpha=0.9)
    bars2 = ax.bar(x + w/2, roc_auc, w, label="ROC-AUC (%)",
                   color=colors, edgecolor="white", linewidth=1.2, alpha=0.55,
                   hatch="///")

    # Value labels
    for bar in bars1:
        ax.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 1,
                f"{bar.get_height():.1f}%", ha="center", va="bottom",
                fontweight="bold", fontsize=11)
    for bar in bars2:
        ax.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 1,
                f"{bar.get_height():.1f}%", ha="center", va="bottom",
                fontsize=10, style="italic")

    ax.set_xticks(x)
    ax.set_xticklabels(models, fontsize=12)
    ax.set_ylabel("Score (%)", fontsize=12)
    ax.set_ylim(0, 85)
    ax.set_title("Binary Foul Detection — Model Comparison", pad=15)
    ax.legend(loc="upper left", framealpha=0.9)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.axhline(y=50, color="red", linestyle="--", linewidth=0.8, alpha=0.5,
               label="Random baseline")
    ax.text(1.35, 51, "Random", color="red", fontsize=9, alpha=0.6)

    # Delta annotation
    ax.annotate("", xy=(1, bal_acc[1]), xytext=(1, bal_acc[0]),
                arrowprops=dict(arrowstyle="<->", color="#198754", lw=2))
    mid = (bal_acc[0] + bal_acc[1]) / 2
    ax.text(1.22, mid, f"+{bal_acc[1]-bal_acc[0]:.1f}%",
            color="#198754", fontweight="bold", fontsize=12, va="center")

    fig.tight_layout()
    path = OUT_DIR / "comparison_main_metrics.png"
    fig.savefig(path, bbox_inches="tight")
    print(f"Saved: {path}")
    plt.close(fig)


# =====================================================================
# Chart 2: Per-class precision / recall / F1
# =====================================================================
def chart_per_class():
    fig, axes = plt.subplots(1, 3, figsize=(14, 5), sharey=True)

    metric_names = ["Precision", "Recall", "F1-Score"]
    vars_data = [vars_precision, vars_recall, vars_f1]
    ours_data = [ours_precision, ours_recall, ours_f1]

    x = np.arange(2)
    w = 0.3

    for ax, mname, vd, od in zip(axes, metric_names, vars_data, ours_data):
        b1 = ax.bar(x - w/2, vd, w, label="VARS Baseline", color=colors[0],
                     edgecolor="white", alpha=0.85)
        b2 = ax.bar(x + w/2, od, w, label="Our Ensemble", color=colors[1],
                     edgecolor="white", alpha=0.85)

        for bar in list(b1) + list(b2):
            h = bar.get_height()
            ax.text(bar.get_x() + bar.get_width()/2, h + 0.01,
                    f"{h:.2f}", ha="center", va="bottom", fontsize=9)

        ax.set_xticks(x)
        ax.set_xticklabels(classes, fontsize=11)
        ax.set_title(mname)
        ax.set_ylim(0, 1.15)
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)

    axes[0].set_ylabel("Score")
    axes[0].legend(loc="upper left", fontsize=9)

    fig.suptitle("Per-Class Performance Comparison", fontweight="bold",
                 fontsize=14, y=1.02)
    fig.tight_layout()
    path = OUT_DIR / "comparison_per_class.png"
    fig.savefig(path, bbox_inches="tight")
    print(f"Saved: {path}")
    plt.close(fig)


# =====================================================================
# Chart 3: Confusion matrices side by side
# =====================================================================
def chart_confusion_matrices():
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.5))

    for ax, cm, title, color in [
        (ax1, vars_cm, "SoccerNet VARS Baseline", "#6C757D"),
        (ax2, ours_cm, "Our V7c Ensemble", "#0D6EFD"),
    ]:
        cm_norm = cm.astype(float) / cm.sum(axis=1, keepdims=True)

        im = ax.imshow(cm_norm, cmap="Blues" if color == "#0D6EFD" else "Greys",
                       vmin=0, vmax=1, aspect="auto")

        for i in range(2):
            for j in range(2):
                txt_color = "white" if cm_norm[i, j] > 0.55 else "black"
                ax.text(j, i, f"{cm[i,j]}\n({cm_norm[i,j]*100:.0f}%)",
                        ha="center", va="center", fontsize=12,
                        fontweight="bold", color=txt_color)

        ax.set_xticks([0, 1])
        ax.set_yticks([0, 1])
        ax.set_xticklabels(["Pred\nNo-Foul", "Pred\nFoul"], fontsize=10)
        ax.set_yticklabels(["True\nNo-Foul", "True\nFoul"], fontsize=10)
        ax.set_title(title, fontsize=12, fontweight="bold", pad=10)

    fig.suptitle("Confusion Matrices", fontweight="bold", fontsize=14, y=1.02)
    fig.tight_layout()
    path = OUT_DIR / "comparison_confusion_matrices.png"
    fig.savefig(path, bbox_inches="tight")
    print(f"Saved: {path}")
    plt.close(fig)


# =====================================================================
# Chart 4: Model efficiency comparison
# =====================================================================
def chart_efficiency():
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10, 4.5))

    # Parameters (log scale)
    bars = ax1.barh(models, param_counts, color=colors, edgecolor="white",
                    height=0.5, alpha=0.85)
    ax1.set_xscale("log")
    ax1.set_xlabel("Trainable Parameters (log scale)")
    ax1.set_title("Model Size")
    for bar, val in zip(bars, param_counts):
        label = f"{val/1e6:.1f}M" if val >= 1e6 else f"{val/1e3:.0f}K"
        ax1.text(val * 1.3, bar.get_y() + bar.get_height()/2,
                 label, va="center", fontweight="bold", fontsize=11)
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)

    # Inference time
    bars = ax2.barh(models, inference_ms, color=colors, edgecolor="white",
                    height=0.5, alpha=0.85)
    ax2.set_xlabel("Inference Time per Action (ms)")
    ax2.set_title("Inference Speed")
    for bar, val in zip(bars, inference_ms):
        label = f"{val:,} ms" if val >= 100 else f"{val} ms"
        ax2.text(val + 80, bar.get_y() + bar.get_height()/2,
                 label, va="center", fontweight="bold", fontsize=11)
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    fig.suptitle("Model Efficiency Comparison", fontweight="bold",
                 fontsize=14, y=1.02)
    fig.tight_layout()
    path = OUT_DIR / "comparison_efficiency.png"
    fig.savefig(path, bbox_inches="tight")
    print(f"Saved: {path}")
    plt.close(fig)


# =====================================================================
# Chart 5: Summary radar / overview table as figure
# =====================================================================
def chart_summary_table():
    fig, ax = plt.subplots(figsize=(9, 4))
    ax.axis("off")

    headers = ["Metric", "SoccerNet VARS\nBaseline", "Our V7c\nEnsemble", "Winner"]
    rows = [
        ["Balanced Accuracy",  "53.7%",    "68.9%  (+15.3%)",  "Ours"],
        ["ROC-AUC",            "56.2%",    "70.8%  (+14.6%)",  "Ours"],
        ["No-Foul Recall",     "28.1%",    "61.3%  (+33.2%)",  "Ours"],
        ["Foul Precision",     "90.9%",    "94.4%  (+3.5%)",   "Ours"],
        ["Model Size",         "~36M",     "~396K",            "Ours (90x smaller)"],
        ["Inference / action", "~3.8s",    "~4ms",             "Ours (~950x faster)"],
        ["Backbone",           "MViTv2-S", "R(2+1)D-18",       "—"],
        ["Task Trained For",   "4-class\noffence-severity", "Binary\nfoul/no-foul", "—"],
    ]

    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc="center",
        cellLoc="center",
    )
    table.auto_set_font_size(False)
    table.set_fontsize(10)
    table.scale(1.0, 1.7)

    # Style header
    for j in range(len(headers)):
        cell = table[0, j]
        cell.set_facecolor("#343A40")
        cell.set_text_props(color="white", fontweight="bold", fontsize=10)

    # Highlight winner column
    for i in range(1, len(rows) + 1):
        winner_cell = table[i, 3]
        txt = rows[i-1][3]
        if "Ours" in txt:
            winner_cell.set_text_props(color="#198754", fontweight="bold")
            table[i, 2].set_facecolor("#D1E7DD")  # light green for our column

    fig.suptitle("SoccerNet VARS Baseline vs Our V7c Ensemble — Full Comparison",
                 fontweight="bold", fontsize=13, y=0.98)
    fig.tight_layout()
    path = OUT_DIR / "comparison_summary_table.png"
    fig.savefig(path, bbox_inches="tight")
    print(f"Saved: {path}")
    plt.close(fig)


# =====================================================================
if __name__ == "__main__":
    print("Generating comparison charts...\n")
    chart_main_metrics()
    chart_per_class()
    chart_confusion_matrices()
    chart_efficiency()
    chart_summary_table()
    print(f"\nAll charts saved to: {OUT_DIR}")
