"""
Train an EfficientNet-B0 classifier for jersey number recognition (0-99).

Dataset: SoccerNet jersey-2023 (train split, known labels only).
Output:  Jersey/model/jersey_efficientnet_b0.pth

Usage:
    python scripts/train_jersey_classifier.py
"""

import json
import os
import random
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
from torchvision import transforms, models
from PIL import Image
from collections import Counter

# ── paths ──────────────────────────────────────────────────────────────
AI_ROOT = Path(__file__).resolve().parent.parent
JERSEY_ROOT = AI_ROOT / "datasets" / "SoccerNet" / "jersey-2023" / "jersey-2023"
TRAIN_IMAGES = JERSEY_ROOT / "train" / "images"
TRAIN_GT = JERSEY_ROOT / "train" / "train_gt.json"
MODEL_OUT_DIR = AI_ROOT / "Jersey" / "model"

# ── hyperparams ────────────────────────────────────────────────────────
NUM_CLASSES = 100        # jersey numbers 0-99
INPUT_H, INPUT_W = 256, 128  # higher res for digit readability
BATCH_SIZE = 256         # fill 12.8 GB VRAM with AMP
NUM_EPOCHS = 50
LR = 1e-3                # scale LR with larger batch
WEIGHT_DECAY = 1e-4
VAL_RATIO = 0.15
FRAMES_PER_PLAYER = 200  # more coverage per epoch
LABEL_SMOOTHING = 0.1
DROPOUT = 0.4
SEED = 42
NUM_WORKERS = 4
PATIENCE = 12
USE_AMP = True           # mixed precision (BF16 on 5070 Ti)
USE_COMPILE = False      # disabled — Triton not available on Windows


def set_seed(seed):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
        torch.backends.cudnn.benchmark = True


# ── dataset ────────────────────────────────────────────────────────────
class JerseyCropDataset(Dataset):
    """
    Per-image dataset: each sample is one crop from a player tracklet.
    Label = jersey number (0-99).
    """

    def __init__(self, player_dirs, labels, transform=None, max_frames=None):
        """
        Args:
            player_dirs: list of Path to player image folders
            labels:      list of int (jersey number per player, 0-99)
            transform:   torchvision transforms
            max_frames:  cap on frames per player (None = use all)
        """
        self.transform = transform
        self.samples = []   # list of (image_path, label)

        for pdir, label in zip(player_dirs, labels):
            imgs = sorted(pdir.glob("*.jpg"))
            if max_frames and len(imgs) > max_frames:
                imgs = random.sample(imgs, max_frames)
            for img_path in imgs:
                self.samples.append((img_path, label))

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        img_path, label = self.samples[idx]
        img = Image.open(img_path).convert("RGB")
        if self.transform:
            img = self.transform(img)
        return img, label


def build_transforms(train=True):
    if train:
        return transforms.Compose([
            transforms.Resize((INPUT_H, INPUT_W)),
            transforms.RandomAffine(degrees=10, translate=(0.08, 0.08), scale=(0.85, 1.15), shear=5),
            transforms.RandomPerspective(distortion_scale=0.15, p=0.3),
            transforms.ColorJitter(brightness=0.4, contrast=0.4, saturation=0.3, hue=0.05),
            transforms.RandomGrayscale(p=0.1),
            transforms.GaussianBlur(kernel_size=3, sigma=(0.1, 1.5)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
            transforms.RandomErasing(p=0.3, scale=(0.02, 0.2)),
        ])
    else:
        return transforms.Compose([
            transforms.Resize((INPUT_H, INPUT_W)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])


def build_model(num_classes, pretrained=True, dropout=0.4):
    model = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.DEFAULT if pretrained else None)
    in_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(dropout),
        nn.Linear(in_features, num_classes),
    )
    return model


def make_sampler(labels):
    """Weighted sampler to handle class imbalance."""
    counter = Counter(labels)
    weights = [1.0 / counter[l] for l in labels]
    return WeightedRandomSampler(weights, num_samples=len(weights), replacement=True)


# ── training loop ──────────────────────────────────────────────────────
def train_one_epoch(model, loader, criterion, optimizer, device, scaler):
    model.train()
    running_loss = 0.0
    correct = 0
    total = 0

    for imgs, labels in loader:
        imgs, labels = imgs.to(device, non_blocking=True), labels.to(device, non_blocking=True)
        optimizer.zero_grad(set_to_none=True)

        with torch.amp.autocast('cuda', enabled=USE_AMP, dtype=torch.bfloat16):
            logits = model(imgs)
            loss = criterion(logits, labels)

        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()

        running_loss += loss.item() * imgs.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == labels).sum().item()
        total += imgs.size(0)

    return running_loss / total, correct / total


@torch.no_grad()
def evaluate(model, loader, criterion, device):
    model.eval()
    running_loss = 0.0
    correct = 0
    total = 0

    for imgs, labels in loader:
        imgs, labels = imgs.to(device, non_blocking=True), labels.to(device, non_blocking=True)
        with torch.amp.autocast('cuda', enabled=USE_AMP, dtype=torch.bfloat16):
            logits = model(imgs)
            loss = criterion(logits, labels)

        running_loss += loss.item() * imgs.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == labels).sum().item()
        total += imgs.size(0)

    return running_loss / total, correct / total


# ── main ───────────────────────────────────────────────────────────────
def main():
    set_seed(SEED)
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device} ({torch.cuda.get_device_name(device) if device.type == 'cuda' else 'cpu'})")

    # Load GT
    with open(TRAIN_GT, "r") as f:
        gt = json.load(f)

    # Filter known players only (label != -1)
    known = {pid: num for pid, num in gt.items() if num != -1}
    print(f"Known players: {len(known)}")

    # Build player lists
    all_pids = sorted(known.keys(), key=int)
    random.shuffle(all_pids)

    # Train/val split by player
    n_val = int(len(all_pids) * VAL_RATIO)
    val_pids = set(all_pids[:n_val])
    train_pids = [p for p in all_pids if p not in val_pids]
    val_pids = list(val_pids)

    print(f"Train players: {len(train_pids)}, Val players: {len(val_pids)}")

    train_dirs = [TRAIN_IMAGES / str(p) for p in train_pids]
    train_labels = [known[p] for p in train_pids]
    val_dirs = [TRAIN_IMAGES / str(p) for p in val_pids]
    val_labels = [known[p] for p in val_pids]

    # Val dataset (fixed, all frames)
    val_ds = JerseyCropDataset(val_dirs, val_labels,
                                transform=build_transforms(train=False),
                                max_frames=None)
    val_loader = DataLoader(val_ds, batch_size=BATCH_SIZE, shuffle=False,
                            num_workers=NUM_WORKERS, pin_memory=True,
                            persistent_workers=(NUM_WORKERS > 0))
    print(f"Val samples: {len(val_ds)}")

    # Model
    model = build_model(NUM_CLASSES, pretrained=True, dropout=DROPOUT).to(device)
    if USE_COMPILE:
        print("Compiling model with torch.compile ...")
        model = torch.compile(model)
    criterion = nn.CrossEntropyLoss(label_smoothing=LABEL_SMOOTHING)
    optimizer = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=NUM_EPOCHS)
    scaler = torch.amp.GradScaler('cuda', enabled=USE_AMP)

    MODEL_OUT_DIR.mkdir(parents=True, exist_ok=True)
    best_val_acc = 0.0
    best_path = MODEL_OUT_DIR / "jersey_efficientnet_b0.pth"

    print(f"\n{'Epoch':>5}  {'TrLoss':>8}  {'TrAcc':>7}  {'VaLoss':>8}  {'VaAcc':>7}  {'LR':>10}")
    print("-" * 55)

    no_improve = 0
    for epoch in range(1, NUM_EPOCHS + 1):
        # Rebuild train dataset each epoch (reshuffle frames)
        train_ds = JerseyCropDataset(train_dirs, train_labels,
                                      transform=build_transforms(train=True),
                                      max_frames=FRAMES_PER_PLAYER)
        train_sample_labels = [l for _, l in train_ds.samples]
        sampler = make_sampler(train_sample_labels)
        train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, sampler=sampler,
                                  num_workers=NUM_WORKERS, pin_memory=True,
                                  persistent_workers=(NUM_WORKERS > 0))

        train_loss, train_acc = train_one_epoch(model, train_loader, criterion, optimizer, device, scaler)
        val_loss, val_acc = evaluate(model, val_loader, criterion, device)
        lr_now = optimizer.param_groups[0]['lr']
        scheduler.step()

        print(f"{epoch:5d}  {train_loss:8.4f}  {train_acc:6.2%}  {val_loss:8.4f}  {val_acc:6.2%}  {lr_now:10.2e}")

        if val_acc > best_val_acc:
            best_val_acc = val_acc
            no_improve = 0
            torch.save({
                'epoch': epoch,
                'model_state_dict': model.state_dict(),
                'val_acc': val_acc,
                'num_classes': NUM_CLASSES,
                'input_size': (INPUT_H, INPUT_W),
            }, best_path)
            print(f"  -> saved best model (val_acc={val_acc:.2%})")
        else:
            no_improve += 1
            if no_improve >= PATIENCE:
                print(f"\nEarly stopping at epoch {epoch} (no improvement for {PATIENCE} epochs)")
                break

    print(f"\nTraining complete. Best val accuracy: {best_val_acc:.2%}")
    print(f"Model saved to: {best_path}")


if __name__ == "__main__":
    main()
