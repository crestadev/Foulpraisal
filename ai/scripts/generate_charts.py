"""
ByteTrack Results Visualization
Generates comparison charts from experiment results.

Run: python scripts/generate_charts.py
Outputs: PNG charts in outputs/soccernet_results/
"""

import json
import matplotlib.pyplot as plt
import numpy as np
from pathlib import Path

# Setup
SCRIPT_DIR = Path(__file__).parent
RESULTS_DIR = SCRIPT_DIR.parent / "outputs" / "soccernet_results"
plt.style.use('seaborn-v0_8-whitegrid')
plt.rcParams['figure.figsize'] = (12, 6)
plt.rcParams['font.size'] = 10

def load_results():
    """Load experiment results from JSON files."""
    results = {}
    
    # Deep ReID results
    deepreid_path = RESULTS_DIR / "deepreid_results.json"
    if deepreid_path.exists():
        with open(deepreid_path) as f:
            results['deepreid'] = json.load(f)
    
    # Gating sweep results
    gating_path = RESULTS_DIR / "gating_sweep_results.json"
    if gating_path.exists():
        with open(gating_path) as f:
            results['gating'] = json.load(f)
    
    return results

def create_deepreid_comparison(results):
    """Create Deep ReID vs HSV baseline comparison chart."""
    if 'deepreid' not in results:
        return
    
    data = results['deepreid']
    
    # HSV Baseline (from FINAL_ANALYSIS.md)
    baseline = {
        'name': 'HSV Baseline',
        'HOTA': 74.179, 'IDF1': 81.45, 'MOTA': 95.24, 'IDSW': 1923, 'IDs': 1359
    }
    
    # Add baseline to comparison
    configs = [baseline] + data
    
    fig, axes = plt.subplots(1, 3, figsize=(15, 5))
    
    # Chart 1: HOTA comparison
    names = [c.get('name', c.get('tracker_name', 'Unknown')) for c in configs]
    hota_vals = [c['HOTA'] for c in configs]
    colors = ['#2ecc71' if n == 'HSV Baseline' else '#3498db' for n in names]
    
    axes[0].barh(names, hota_vals, color=colors)
    axes[0].set_xlabel('HOTA Score')
    axes[0].set_title('HOTA Comparison (Higher is Better)')
    axes[0].set_xlim([72, 75])
    for i, v in enumerate(hota_vals):
        axes[0].text(v + 0.05, i, f'{v:.2f}', va='center', fontsize=9)
    
    # Chart 2: IDSW comparison (lower is better)
    idsw_vals = [c['IDSW'] for c in configs]
    colors = ['#2ecc71' if n == 'HSV Baseline' else '#e74c3c' if v < baseline['IDSW'] else '#3498db' for n, v in zip(names, idsw_vals)]
    
    axes[1].barh(names, idsw_vals, color=colors)
    axes[1].set_xlabel('ID Switches')
    axes[1].set_title('ID Switches Comparison (Lower is Better)')
    for i, v in enumerate(idsw_vals):
        axes[1].text(v + 10, i, f'{int(v)}', va='center', fontsize=9)
    
    # Chart 3: IDs vs Ground Truth
    ids_vals = [c['IDs'] for c in configs]
    gt_ids = 1427  # Ground truth
    
    axes[2].barh(names, ids_vals, color='#9b59b6', alpha=0.7)
    axes[2].axvline(x=gt_ids, color='red', linestyle='--', label=f'Ground Truth ({gt_ids})')
    axes[2].set_xlabel('Number of Track IDs')
    axes[2].set_title('Track IDs vs Ground Truth')
    axes[2].legend()
    for i, v in enumerate(ids_vals):
        axes[2].text(v + 10, i, f'{int(v)}', va='center', fontsize=9)
    
    plt.tight_layout()
    plt.savefig(RESULTS_DIR / 'chart_deepreid_comparison.png', dpi=150, bbox_inches='tight')
    plt.close()
    print("Generated: chart_deepreid_comparison.png")

def create_gating_comparison(results):
    """Create appearance gating threshold comparison chart."""
    if 'gating' not in results:
        return
    
    data = results['gating']
    
    fig, axes = plt.subplots(2, 2, figsize=(14, 10))
    
    # Extract values
    names = [c.get('name', c.get('tracker_name', '')) for c in data]
    thresholds = [c.get('app_thresh', 0) for c in data]
    hota = [c['HOTA'] for c in data]
    idsw = [c['IDSW'] for c in data]
    idf1 = [c['IDF1'] for c in data]
    ids = [c['IDs'] for c in data]
    
    # Sort by threshold
    sorted_idx = np.argsort(thresholds)
    thresholds = [thresholds[i] for i in sorted_idx]
    hota = [hota[i] for i in sorted_idx]
    idsw = [idsw[i] for i in sorted_idx]
    idf1 = [idf1[i] for i in sorted_idx]
    ids = [ids[i] for i in sorted_idx]
    
    # Plot 1: HOTA vs Threshold
    axes[0, 0].plot(thresholds, hota, 'bo-', linewidth=2, markersize=8)
    axes[0, 0].set_xlabel('Appearance Gating Threshold')
    axes[0, 0].set_ylabel('HOTA')
    axes[0, 0].set_title('HOTA vs Appearance Threshold')
    axes[0, 0].grid(True, alpha=0.3)
    
    # Plot 2: IDSW vs Threshold
    axes[0, 1].plot(thresholds, idsw, 'ro-', linewidth=2, markersize=8)
    axes[0, 1].set_xlabel('Appearance Gating Threshold')
    axes[0, 1].set_ylabel('ID Switches')
    axes[0, 1].set_title('ID Switches vs Appearance Threshold')
    axes[0, 1].grid(True, alpha=0.3)
    
    # Plot 3: IDF1 vs Threshold
    axes[1, 0].plot(thresholds, idf1, 'go-', linewidth=2, markersize=8)
    axes[1, 0].set_xlabel('Appearance Gating Threshold')
    axes[1, 0].set_ylabel('IDF1')
    axes[1, 0].set_title('IDF1 vs Appearance Threshold')
    axes[1, 0].grid(True, alpha=0.3)
    
    # Plot 4: Track IDs vs Threshold
    axes[1, 1].plot(thresholds, ids, 'mo-', linewidth=2, markersize=8)
    axes[1, 1].axhline(y=1427, color='red', linestyle='--', label='Ground Truth (1427)')
    axes[1, 1].set_xlabel('Appearance Gating Threshold')
    axes[1, 1].set_ylabel('Track IDs')
    axes[1, 1].set_title('Track IDs vs Appearance Threshold')
    axes[1, 1].legend()
    axes[1, 1].grid(True, alpha=0.3)
    
    plt.tight_layout()
    plt.savefig(RESULTS_DIR / 'chart_gating_sweep.png', dpi=150, bbox_inches='tight')
    plt.close()
    print("Generated: chart_gating_sweep.png")

def create_summary_chart(results):
    """Create overall summary comparison chart."""
    # Best configurations from each approach
    best_configs = [
        {'name': 'HSV Baseline\n(Production)', 'HOTA': 74.179, 'IDF1': 81.45, 'IDSW': 1923, 'IDs': 1359},
    ]
    
    if 'deepreid' in results:
        # Best DeepReID config (lowest IDSW)
        best_dr = min(results['deepreid'], key=lambda x: x['IDSW'])
        best_configs.append({
            'name': f"Deep ReID\n({best_dr.get('name', 'best')})",
            'HOTA': best_dr['HOTA'],
            'IDF1': best_dr['IDF1'],
            'IDSW': best_dr['IDSW'],
            'IDs': best_dr['IDs']
        })
    
    if 'gating' in results:
        # Best gating config (highest HOTA)
        best_gt = max(results['gating'], key=lambda x: x['HOTA'])
        best_configs.append({
            'name': f"Gating Sweep\n({best_gt.get('name', 'best')})",
            'HOTA': best_gt['HOTA'],
            'IDF1': best_gt['IDF1'],
            'IDSW': best_gt['IDSW'],
            'IDs': best_gt['IDs']
        })
    
    fig, ax = plt.subplots(figsize=(12, 6))
    
    x = np.arange(len(best_configs))
    width = 0.2
    
    names = [c['name'] for c in best_configs]
    
    # Normalize metrics for comparison
    hota = [c['HOTA'] for c in best_configs]
    idf1 = [c['IDF1'] for c in best_configs]
    idsw_norm = [100 - (c['IDSW'] / 30) for c in best_configs]  # Invert and scale
    ids_norm = [(1427 - abs(c['IDs'] - 1427)) / 1427 * 100 for c in best_configs]  # Closeness to GT
    
    bars1 = ax.bar(x - 1.5*width, hota, width, label='HOTA', color='#3498db')
    bars2 = ax.bar(x - 0.5*width, idf1, width, label='IDF1', color='#2ecc71')
    bars3 = ax.bar(x + 0.5*width, idsw_norm, width, label='IDSW Score\n(100 - IDSW/30)', color='#e74c3c')
    bars4 = ax.bar(x + 1.5*width, ids_norm, width, label='IDs Accuracy', color='#9b59b6')
    
    ax.set_ylabel('Score')
    ax.set_title('ByteTrack Configuration Comparison - Best from Each Approach')
    ax.set_xticks(x)
    ax.set_xticklabels(names)
    ax.legend(loc='lower right')
    ax.set_ylim([0, 100])
    ax.grid(True, alpha=0.3, axis='y')
    
    plt.tight_layout()
    plt.savefig(RESULTS_DIR / 'chart_summary_comparison.png', dpi=150, bbox_inches='tight')
    plt.close()
    print("Generated: chart_summary_comparison.png")

def main():
    print("Loading experiment results...")
    results = load_results()
    
    if not results:
        print("No results found!")
        return
    
    print(f"Found results: {list(results.keys())}")
    
    print("\nGenerating charts...")
    create_deepreid_comparison(results)
    create_gating_comparison(results)
    create_summary_chart(results)
    
    print("\nDone! Charts saved in:", RESULTS_DIR)

if __name__ == "__main__":
    main()
