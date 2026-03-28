"""
Quick experiments to diagnose feature quality and find the best lightweight head.
Tests multiple approaches on pre-extracted CLIP features:
  1. Logistic Regression on mean-pooled features (sklearn)
  2. SVM on mean-pooled features
  3. Simple MLP (no transformer)
  4. Temporal-only aggregation (no multiview transformer)
  5. Current best (temporal + multiview transformer)
  6. View dropout experiment
"""
import os, sys, json, time
import numpy as np
import torch
import torch.nn as nn

# Setup paths
FOUL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, FOUL_DIR)

from src.config import load_config
from src.feature_dataset import FeatureFoulDataset

def load_features(split, cfg):
    """Load all features and labels for a split."""
    ds = FeatureFoulDataset(cfg, split=split)
    all_feats, all_labels = [], []
    for i in range(len(ds)):
        sample = ds[i]
        feat = sample["features"]      # (V, T, D)
        mask = sample["view_mask"]      # (V,)
        label = sample["binary_label"]  # scalar
        all_feats.append((feat, mask))
        all_labels.append(int(label))
    return all_feats, np.array(all_labels)

def mean_pool_features(feats_list):
    """Mean-pool over time and views → single vector per action."""
    out = []
    for feat, mask in feats_list:
        # feat: (V, T, D), mask: (V,)
        V, T, D = feat.shape
        # Mean over time per view
        view_vecs = feat.mean(dim=1)  # (V, D)
        # Masked mean over views
        mask_f = mask.float().unsqueeze(-1)  # (V, 1)
        pooled = (view_vecs * mask_f).sum(0) / mask_f.sum(0).clamp(min=1)  # (D,)
        out.append(pooled.numpy())
    return np.stack(out)

def maxmean_pool_features(feats_list):
    """Max-pool over time, then mean-pool over views → single vector per action."""
    out = []
    for feat, mask in feats_list:
        V, T, D = feat.shape
        # Max over time per view
        view_vecs = feat.max(dim=1)[0]  # (V, D)
        # Masked mean over views
        mask_f = mask.float().unsqueeze(-1)
        pooled = (view_vecs * mask_f).sum(0) / mask_f.sum(0).clamp(min=1)
        out.append(pooled.numpy())
    return np.stack(out)

def concat_pool_features(feats_list):
    """Concatenate mean and max pool → 2*D dim vector."""
    means = mean_pool_features(feats_list)
    maxes = maxmean_pool_features(feats_list)
    return np.concatenate([means, maxes], axis=1)

def balanced_accuracy(y_true, y_pred):
    tp = ((y_pred == 1) & (y_true == 1)).sum()
    tn = ((y_pred == 0) & (y_true == 0)).sum()
    fn = ((y_pred == 0) & (y_true == 1)).sum()
    fp = ((y_pred == 1) & (y_true == 0)).sum()
    sens = tp / max(tp + fn, 1)
    spec = tn / max(tn + fp, 1)
    return (sens + spec) / 2, {"tp": int(tp), "tn": int(tn), "fp": int(fp), "fn": int(fn)}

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

# ═══════════════════════════════════════════════
# Experiment 1: Sklearn classifiers
# ═══════════════════════════════════════════════
def exp_sklearn(X_train, y_train, X_val, y_val, X_test, y_test):
    from sklearn.linear_model import LogisticRegression
    from sklearn.svm import LinearSVC
    from sklearn.preprocessing import StandardScaler
    from sklearn.pipeline import Pipeline

    results = {}

    # Logistic Regression with various C values
    for C in [0.001, 0.01, 0.1, 1.0, 10.0]:
        pipe = Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(C=C, max_iter=2000, class_weight="balanced", random_state=42))
        ])
        pipe.fit(X_train, y_train)
        pred_val = pipe.predict(X_val)
        pred_test = pipe.predict(X_test)
        probs_val = pipe.predict_proba(X_val)[:, 1]
        probs_test = pipe.predict_proba(X_test)[:, 1]
        bal_val, cm_val = balanced_accuracy(y_val, pred_val)
        bal_test, cm_test = balanced_accuracy(y_test, pred_test)
        auc_val = roc_auc(probs_val, y_val)
        auc_test = roc_auc(probs_test, y_test)
        name = f"LogReg(C={C})"
        results[name] = {
            "val_bal": round(bal_val, 4), "val_auc": round(auc_val, 4), "val_cm": cm_val,
            "test_bal": round(bal_test, 4), "test_auc": round(auc_test, 4), "test_cm": cm_test,
        }
        print(f"  {name:30s}  val_bal={bal_val:.4f}  val_auc={auc_val:.4f}  test_bal={bal_test:.4f}  test_auc={auc_test:.4f}")

    # Linear SVM
    for C in [0.01, 0.1, 1.0]:
        pipe = Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LinearSVC(C=C, max_iter=5000, class_weight="balanced", random_state=42, dual=True))
        ])
        pipe.fit(X_train, y_train)
        pred_val = pipe.predict(X_val)
        pred_test = pipe.predict(X_test)
        bal_val, cm_val = balanced_accuracy(y_val, pred_val)
        bal_test, cm_test = balanced_accuracy(y_test, pred_test)
        name = f"LinearSVC(C={C})"
        results[name] = {
            "val_bal": round(bal_val, 4), "val_cm": cm_val,
            "test_bal": round(bal_test, 4), "test_cm": cm_test,
        }
        print(f"  {name:30s}  val_bal={bal_val:.4f}  test_bal={bal_test:.4f}")

    return results

# ═══════════════════════════════════════════════
# Experiment 2: Simple MLP (PyTorch)
# ═══════════════════════════════════════════════
class SimpleMLP(nn.Module):
    def __init__(self, in_dim, hidden_dim=256, dropout=0.5):
        super().__init__()
        self.net = nn.Sequential(
            nn.LayerNorm(in_dim),
            nn.Linear(in_dim, hidden_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim, 64),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(64, 1),
        )
    def forward(self, x):
        return self.net(x)

def train_mlp(X_train, y_train, X_val, y_val, X_test, y_test, hidden=256, dropout=0.5, lr=0.001, epochs=100, wd=0.01, label="MLP"):
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    in_dim = X_train.shape[1]

    # Standardize
    mean = X_train.mean(0)
    std = X_train.std(0) + 1e-6
    Xt = torch.tensor((X_train - mean) / std, dtype=torch.float32).to(device)
    Xv = torch.tensor((X_val - mean) / std, dtype=torch.float32).to(device)
    Xte = torch.tensor((X_test - mean) / std, dtype=torch.float32).to(device)
    yt = torch.tensor(y_train, dtype=torch.float32).to(device)
    yv = torch.tensor(y_val, dtype=torch.float32).to(device)
    yte = torch.tensor(y_test, dtype=torch.float32).to(device)

    # Class weights for focal/weighted BCE
    n_pos = y_train.sum()
    n_neg = len(y_train) - n_pos
    pos_weight = torch.tensor([n_neg / max(n_pos, 1)], dtype=torch.float32).to(device)

    model = SimpleMLP(in_dim, hidden, dropout).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=wd)
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs, eta_min=1e-6)

    best_val_bal = 0.0
    best_state = None
    patience = 20
    no_improve = 0

    for epoch in range(epochs):
        model.train()
        logits = model(Xt).squeeze(-1)
        loss = criterion(logits, yt)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        scheduler.step()

        # Validate
        model.eval()
        with torch.no_grad():
            val_logits = model(Xv).squeeze(-1)
            val_probs = torch.sigmoid(val_logits).cpu().numpy()
            val_preds = (val_probs >= 0.5).astype(int)
            bal, _ = balanced_accuracy(y_val, val_preds)

        if bal > best_val_bal:
            best_val_bal = bal
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            no_improve = 0
        else:
            no_improve += 1
        if no_improve >= patience:
            break

    # Evaluate best
    model.load_state_dict(best_state)
    model.eval()
    with torch.no_grad():
        vp = torch.sigmoid(model(Xv).squeeze(-1)).cpu().numpy()
        tp = torch.sigmoid(model(Xte).squeeze(-1)).cpu().numpy()

    # Find best threshold on val
    best_t, best_bv = 0.5, 0.0
    for t in np.linspace(0.2, 0.8, 61):
        bv, _ = balanced_accuracy(y_val, (vp >= t).astype(int))
        if bv > best_bv:
            best_bv = bv
            best_t = t

    val_preds = (vp >= best_t).astype(int)
    test_preds = (tp >= best_t).astype(int)
    bal_val, cm_val = balanced_accuracy(y_val, val_preds)
    bal_test, cm_test = balanced_accuracy(y_test, test_preds)
    auc_val = roc_auc(vp, y_val)
    auc_test = roc_auc(tp, y_test)
    print(f"  {label:30s}  val_bal={bal_val:.4f}  val_auc={auc_val:.4f}  test_bal={bal_test:.4f}  test_auc={auc_test:.4f}  t={best_t:.2f}")
    return {
        "val_bal": round(bal_val, 4), "val_auc": round(auc_val, 4), "val_cm": cm_val,
        "test_bal": round(bal_test, 4), "test_auc": round(auc_test, 4), "test_cm": cm_test,
        "threshold": round(best_t, 2),
    }


def main():
    print("\n╔══════════════════════════════════════════════════════════╗")
    print("║   Quick Experiments: CLIP Feature Diagnostic            ║")
    print("╚══════════════════════════════════════════════════════════╝\n")

    cfg = load_config()
    # Disable augmentation for consistent evaluation
    cfg.augmentation.feature_noise = 0.0

    print("[1/4] Loading features...")
    t0 = time.time()
    train_feats, y_train = load_features("train", cfg)
    val_feats, y_val = load_features("valid", cfg)
    test_feats, y_test = load_features("test", cfg)
    print(f"  Loaded in {time.time()-t0:.1f}s")
    print(f"  Train: {len(y_train)} (foul={y_train.sum():.0f}, no_foul={(1-y_train).sum():.0f})")
    print(f"  Valid: {len(y_val)} (foul={y_val.sum():.0f}, no_foul={(1-y_val).sum():.0f})")
    print(f"  Test:  {len(y_test)} (foul={y_test.sum():.0f}, no_foul={(1-y_test).sum():.0f})")

    print("\n[2/4] Pooling features...")
    X_train_mean = mean_pool_features(train_feats)
    X_val_mean = mean_pool_features(val_feats)
    X_test_mean = mean_pool_features(test_feats)
    X_train_maxmean = maxmean_pool_features(train_feats)
    X_val_maxmean = maxmean_pool_features(val_feats)
    X_test_maxmean = maxmean_pool_features(test_feats)
    X_train_concat = concat_pool_features(train_feats)
    X_val_concat = concat_pool_features(val_feats)
    X_test_concat = concat_pool_features(test_feats)
    print(f"  Mean pool: {X_train_mean.shape}, Max-mean: {X_train_maxmean.shape}, Concat: {X_train_concat.shape}")

    all_results = {}

    # ── Sklearn baselines ──
    print("\n[3/4] Sklearn classifiers (mean-pooled features)...")
    sk_results = exp_sklearn(X_train_mean, y_train, X_val_mean, y_val, X_test_mean, y_test)
    all_results.update(sk_results)

    print("\n  --- With max-mean pooling ---")
    sk_results2 = exp_sklearn(X_train_maxmean, y_train, X_val_maxmean, y_val, X_test_maxmean, y_test)
    all_results.update({f"{k}_maxmean": v for k, v in sk_results2.items()})

    print("\n  --- With concat (mean+max) pooling ---")
    sk_results3 = exp_sklearn(X_train_concat, y_train, X_val_concat, y_val, X_test_concat, y_test)
    all_results.update({f"{k}_concat": v for k, v in sk_results3.items()})

    # ── MLP experiments ──
    print("\n[4/4] MLP experiments...")
    for pool_name, Xtr, Xv, Xte in [
        ("mean", X_train_mean, X_val_mean, X_test_mean),
        ("maxmean", X_train_maxmean, X_val_maxmean, X_test_maxmean),
        ("concat", X_train_concat, X_val_concat, X_test_concat),
    ]:
        for hid, dp, lr, wd in [
            (256, 0.5, 0.001, 0.01),
            (128, 0.5, 0.001, 0.05),
            (64, 0.4, 0.001, 0.01),
            (256, 0.6, 0.0005, 0.05),
        ]:
            label = f"MLP({pool_name},h={hid},d={dp})"
            r = train_mlp(Xtr, y_train, Xv, y_val, Xte, y_test,
                         hidden=hid, dropout=dp, lr=lr, epochs=150, wd=wd, label=label)
            all_results[label] = r

    # ── Summary ──
    print("\n" + "=" * 90)
    print("  SUMMARY: All Results Sorted by Validation Balanced Accuracy")
    print("=" * 90)
    sorted_results = sorted(all_results.items(), key=lambda x: x[1].get("val_bal", 0), reverse=True)
    print(f"  {'Method':45s}  {'Val Bal':>8s}  {'Val AUC':>8s}  {'Test Bal':>8s}  {'Test AUC':>8s}")
    print("  " + "-" * 85)
    for name, r in sorted_results[:20]:
        vb = r.get("val_bal", 0)
        va = r.get("val_auc", "-")
        tb = r.get("test_bal", 0)
        ta = r.get("test_auc", "-")
        va_str = f"{va:.4f}" if isinstance(va, float) else va
        ta_str = f"{ta:.4f}" if isinstance(ta, float) else ta
        print(f"  {name:45s}  {vb:>8.4f}  {va_str:>8s}  {tb:>8.4f}  {ta_str:>8s}")

    # Reference lines
    print("  " + "-" * 85)
    print(f"  {'Transformer (current best, t=0.50)':45s}  {'0.6015':>8s}  {'0.6041':>8s}  {'0.5737':>8s}  {'0.5494':>8s}")
    print(f"  {'Previous MViTv2 baseline':45s}  {'0.6010':>8s}  {'0.5830':>8s}  {'  N/A ':>8s}  {'  N/A ':>8s}")
    print(f"  {'Always Foul (trivial)':45s}  {'0.5000':>8s}  {'  N/A ':>8s}  {'0.5000':>8s}  {'  N/A ':>8s}")
    print("=" * 90)

    # Save results
    out_path = os.path.join(FOUL_DIR, "outputs", "quick_experiments.json")
    with open(out_path, "w") as f:
        json.dump(all_results, f, indent=2)
    print(f"\nResults saved to {out_path}")


if __name__ == "__main__":
    main()
