"""
Advanced feature experiments:
1. Temporal-difference features (captures motion/change)
2. Stratified K-fold cross-validation on train+val for robust selection
3. SMOTE / oversampling on features
4. Ensemble of best models
"""
import os, sys, json, time, warnings
import numpy as np
import torch
from collections import defaultdict

warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", category=UserWarning)

FOUL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, FOUL_DIR)

from src.config import load_config
from src.feature_dataset import FeatureFoulDataset
from sklearn.linear_model import LogisticRegression
from sklearn.svm import LinearSVC
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.model_selection import StratifiedKFold


def load_features_raw(split, cfg):
    """Load raw features per sample: list of (V, T, 768) tensors + labels."""
    ds = FeatureFoulDataset(cfg, split=split)
    feats, labels = [], []
    for i in range(len(ds)):
        s = ds[i]
        feats.append((s["features"], s["view_mask"]))
        labels.append(int(s["binary_label"]))
    return feats, np.array(labels)


def extract_rich_features(feats_list):
    """Extract rich feature vectors per action:
    - mean over frames per view → mean over views (768)
    - max over frames per view → mean over views (768)
    - std over frames per view → mean over views (768)
    - mean temporal difference per view → mean over views (768)
    - max temporal difference per view → mean over views (768)
    Total: 5 * 768 = 3840 dims
    """
    out = []
    for feat, mask in feats_list:
        V, T, D = feat.shape
        mask_f = mask.float().unsqueeze(-1)  # (V, 1)

        # Per-view temporal stats
        v_mean = feat.mean(dim=1)          # (V, D)
        v_max = feat.max(dim=1)[0]         # (V, D)
        v_std = feat.std(dim=1)            # (V, D)

        # Temporal differences: frame[t+1] - frame[t]
        if T > 1:
            diffs = feat[:, 1:, :] - feat[:, :-1, :]  # (V, T-1, D)
            v_diff_mean = diffs.mean(dim=1)            # (V, D) - average change
            v_diff_max = diffs.abs().max(dim=1)[0]     # (V, D) - max absolute change
        else:
            v_diff_mean = torch.zeros(V, D)
            v_diff_max = torch.zeros(V, D)

        # Masked mean over views
        def masked_mean(x):
            return (x * mask_f).sum(0) / mask_f.sum(0).clamp(min=1)

        pooled = torch.cat([
            masked_mean(v_mean),
            masked_mean(v_max),
            masked_mean(v_std),
            masked_mean(v_diff_mean),
            masked_mean(v_diff_max),
        ])
        out.append(pooled.numpy())
    return np.stack(out)


def extract_compact_features(feats_list):
    """More compact features:
    - mean features (768)
    - temporal diff mean (768)
    Total: 1536
    """
    out = []
    for feat, mask in feats_list:
        V, T, D = feat.shape
        mask_f = mask.float().unsqueeze(-1)
        v_mean = feat.mean(dim=1)
        if T > 1:
            diffs = feat[:, 1:, :] - feat[:, :-1, :]
            v_diff_mean = diffs.mean(dim=1)
        else:
            v_diff_mean = torch.zeros(V, D)
        def masked_mean(x):
            return (x * mask_f).sum(0) / mask_f.sum(0).clamp(min=1)
        pooled = torch.cat([masked_mean(v_mean), masked_mean(v_diff_mean)])
        out.append(pooled.numpy())
    return np.stack(out)


def maxmean_pool(feats_list):
    """Max-pool over time, then mean over views."""
    out = []
    for feat, mask in feats_list:
        V, T, D = feat.shape
        mask_f = mask.float().unsqueeze(-1)
        v_max = feat.max(dim=1)[0]
        pooled = (v_max * mask_f).sum(0) / mask_f.sum(0).clamp(min=1)
        out.append(pooled.numpy())
    return np.stack(out)


def balanced_accuracy(y_true, y_pred):
    tp = ((y_pred == 1) & (y_true == 1)).sum()
    tn = ((y_pred == 0) & (y_true == 0)).sum()
    fn = ((y_pred == 0) & (y_true == 1)).sum()
    fp = ((y_pred == 1) & (y_true == 0)).sum()
    sens = tp / max(tp + fn, 1)
    spec = tn / max(tn + fp, 1)
    return (sens + spec) / 2


def roc_auc(probs, targets):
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


def kfold_eval(X, y, clf_factory, n_splits=5, seed=42):
    """Stratified K-fold cross-validation, returns mean±std balanced accuracy."""
    skf = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=seed)
    scores = []
    for train_idx, val_idx in skf.split(X, y):
        Xt, Xv = X[train_idx], X[val_idx]
        yt, yv = y[train_idx], y[val_idx]
        pipe = Pipeline([("scaler", StandardScaler()), ("clf", clf_factory())])
        pipe.fit(Xt, yt)
        preds = pipe.predict(Xv)
        scores.append(balanced_accuracy(yv, preds))
    return np.mean(scores), np.std(scores)


def main():
    print("\n╔══════════════════════════════════════════════════════════╗")
    print("║   Advanced Feature Experiments                          ║")
    print("╚══════════════════════════════════════════════════════════╝\n")

    cfg = load_config()
    cfg.augmentation.feature_noise = 0.0

    print("[1/5] Loading features...")
    t0 = time.time()
    train_feats, y_train = load_features_raw("train", cfg)
    val_feats, y_val = load_features_raw("valid", cfg)
    test_feats, y_test = load_features_raw("test", cfg)
    print(f"  Loaded in {time.time()-t0:.1f}s")

    print("[2/5] Extracting feature representations...")
    X_train_rich = extract_rich_features(train_feats)
    X_val_rich = extract_rich_features(val_feats)
    X_test_rich = extract_rich_features(test_feats)

    X_train_compact = extract_compact_features(train_feats)
    X_val_compact = extract_compact_features(val_feats)
    X_test_compact = extract_compact_features(test_feats)

    X_train_maxmean = maxmean_pool(train_feats)
    X_val_maxmean = maxmean_pool(val_feats)
    X_test_maxmean = maxmean_pool(test_feats)

    print(f"  Rich: {X_train_rich.shape}, Compact: {X_train_compact.shape}, MaxMean: {X_train_maxmean.shape}")

    results = {}

    # ═══════════════════════════════════════════════
    # Part 1: Temporal Diff Features with Sklearn
    # ═══════════════════════════════════════════════
    print("\n[3/5] Sklearn on temporal-diff features...")
    for feat_name, Xtr, Xv, Xte in [
        ("rich(5x768)", X_train_rich, X_val_rich, X_test_rich),
        ("compact(2x768)", X_train_compact, X_val_compact, X_test_compact),
        ("maxmean(768)", X_train_maxmean, X_val_maxmean, X_test_maxmean),
    ]:
        for C in [0.001, 0.01, 0.1, 1.0]:
            pipe = Pipeline([
                ("scaler", StandardScaler()),
                ("clf", LogisticRegression(C=C, max_iter=3000, class_weight="balanced", random_state=42))
            ])
            pipe.fit(Xtr, y_train)
            pred_v = pipe.predict(Xv)
            pred_t = pipe.predict(Xte)
            probs_v = pipe.predict_proba(Xv)[:, 1]
            probs_t = pipe.predict_proba(Xte)[:, 1]
            bv = balanced_accuracy(y_val, pred_v)
            bt = balanced_accuracy(y_test, pred_t)
            av = roc_auc(probs_v, y_val)
            at = roc_auc(probs_t, y_test)
            name = f"LR(C={C})_{feat_name}"
            results[name] = {"val_bal": round(bv, 4), "val_auc": round(av, 4),
                             "test_bal": round(bt, 4), "test_auc": round(at, 4)}
            print(f"  {name:45s}  vb={bv:.4f}  va={av:.4f}  tb={bt:.4f}  ta={at:.4f}")

    # ═══════════════════════════════════════════════
    # Part 2: K-Fold Cross-Validation on train+val
    # ═══════════════════════════════════════════════
    print("\n[4/5] Stratified 5-fold CV on train+val (most robust)...")
    X_all = np.concatenate([X_train_rich, X_val_rich])
    y_all = np.concatenate([y_train, y_val])
    X_all_compact = np.concatenate([X_train_compact, X_val_compact])
    X_all_maxmean = np.concatenate([X_train_maxmean, X_val_maxmean])
    print(f"  Combined: {X_all.shape}, labels: foul={y_all.sum()}, no_foul={(1-y_all).sum()}")

    kfold_results = {}
    for feat_name, Xa in [("rich(5x768)", X_all), ("compact(2x768)", X_all_compact), ("maxmean(768)", X_all_maxmean)]:
        for C in [0.001, 0.01, 0.1, 1.0]:
            clf_fn = lambda C=C: LogisticRegression(C=C, max_iter=3000, class_weight="balanced", random_state=42)
            mean_s, std_s = kfold_eval(Xa, y_all, clf_fn)
            name = f"5-Fold LR(C={C})_{feat_name}"
            kfold_results[name] = {"cv_mean": round(mean_s, 4), "cv_std": round(std_s, 4)}
            print(f"  {name:45s}  cv_bal={mean_s:.4f} ± {std_s:.4f}")

        for C in [0.01, 0.1, 1.0]:
            clf_fn = lambda C=C: LinearSVC(C=C, max_iter=5000, class_weight="balanced", random_state=42, dual=True)
            mean_s, std_s = kfold_eval(Xa, y_all, clf_fn)
            name = f"5-Fold SVC(C={C})_{feat_name}"
            kfold_results[name] = {"cv_mean": round(mean_s, 4), "cv_std": round(std_s, 4)}
            print(f"  {name:45s}  cv_bal={mean_s:.4f} ± {std_s:.4f}")

    # ═══════════════════════════════════════════════
    # Part 3: Train best model on all train+val, test on test
    # ═══════════════════════════════════════════════
    print("\n[5/5] Best models retrained on train+val → evaluate on test...")
    final_results = {}
    for feat_name, Xa, Xte in [
        ("rich(5x768)", X_all, X_test_rich),
        ("compact(2x768)", X_all_compact, X_test_compact),
        ("maxmean(768)", X_all_maxmean, X_test_maxmean),
    ]:
        for C in [0.001, 0.01, 0.1, 1.0]:
            pipe = Pipeline([
                ("scaler", StandardScaler()),
                ("clf", LogisticRegression(C=C, max_iter=3000, class_weight="balanced", random_state=42))
            ])
            pipe.fit(Xa, y_all)
            pred_t = pipe.predict(Xte)
            probs_t = pipe.predict_proba(Xte)[:, 1]
            bt = balanced_accuracy(y_test, pred_t)
            at = roc_auc(probs_t, y_test)
            name = f"Final LR(C={C})_{feat_name}"
            final_results[name] = {"test_bal": round(bt, 4), "test_auc": round(at, 4)}
            print(f"  {name:45s}  test_bal={bt:.4f}  test_auc={at:.4f}")

    # ═══════════════════════════════════════════════
    # Summary
    # ═══════════════════════════════════════════════
    print("\n" + "=" * 95)
    print("  PART A: Standard train/val/test Results (sorted by val_bal)")
    print("=" * 95)
    sorted_r = sorted(results.items(), key=lambda x: x[1]["val_bal"], reverse=True)
    print(f"  {'Method':45s}  {'Val Bal':>8s}  {'Val AUC':>8s}  {'Test Bal':>8s}  {'Test AUC':>8s}")
    for n, r in sorted_r[:15]:
        print(f"  {n:45s}  {r['val_bal']:>8.4f}  {r['val_auc']:>8.4f}  {r['test_bal']:>8.4f}  {r['test_auc']:>8.4f}")

    print(f"\n  {'Transformer (current best)':45s}  {'0.6015':>8s}  {'0.6041':>8s}  {'0.5737':>8s}  {'0.5494':>8s}")
    print(f"  {'Previous MViTv2 baseline':45s}  {'0.6010':>8s}  {'0.5830':>8s}")

    print("\n" + "=" * 95)
    print("  PART B: 5-Fold CV Results (most reliable)")
    print("=" * 95)
    sorted_k = sorted(kfold_results.items(), key=lambda x: x[1]["cv_mean"], reverse=True)
    for n, r in sorted_k:
        print(f"  {n:45s}  bal_acc={r['cv_mean']:.4f} ± {r['cv_std']:.4f}")

    print("\n" + "=" * 95)
    print("  PART C: Final models (trained on ALL train+val → test)")
    print("=" * 95)
    sorted_f = sorted(final_results.items(), key=lambda x: x[1]["test_bal"], reverse=True)
    for n, r in sorted_f[:10]:
        print(f"  {n:45s}  test_bal={r['test_bal']:.4f}  test_auc={r['test_auc']:.4f}")
    print("=" * 95)

    # Save
    all_out = {"standard": results, "kfold": kfold_results, "final": final_results}
    out_path = os.path.join(FOUL_DIR, "outputs", "advanced_experiments.json")
    with open(out_path, "w") as f:
        json.dump(all_out, f, indent=2)
    print(f"\nSaved to {out_path}")


if __name__ == "__main__":
    main()
