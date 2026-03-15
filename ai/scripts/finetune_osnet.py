"""
Fine-tune OSNet on SoccerNet player crops for football-specific ReID.

Uses torchreid's training engine with triplet + softmax loss on crops
extracted by extract_reid_crops.py.

"""

import argparse
import os
import re
import sys
from pathlib import Path

import torch

# ── torchreid imports ────────────────────────────────────────────────
try:
    from torchreid.reid import models as reid_models
    from torchreid.reid import optim as reid_optim
    from torchreid.reid.data import ImageDataset, register_image_dataset, ImageDataManager
    from torchreid.reid.engine.image import ImageTripletEngine
except ImportError:
    from torchreid import models as reid_models
    from torchreid import optim as reid_optim
    from torchreid.data import ImageDataset, register_image_dataset, ImageDataManager
    from torchreid.engine.image import ImageTripletEngine


SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
DEFAULT_DATASET = AI_ROOT / "datasets" / "soccernet_reid"
DEFAULT_SAVE_DIR = AI_ROOT / "models" / "reid_finetuned"


# ── Custom dataset class ────────────────────────────────────────────

class SoccerNetReID(ImageDataset):
    """SoccerNet player ReID dataset following torchreid conventions.

    Each identity folder has name like `SNMOT-060_pid0001`.
    We map each unique folder name to a unique integer pid.
    `camid` is derived from the sequence prefix (each sequence is a different camera).
    """
    dataset_dir = ""

    def __init__(self, root="", **kwargs):
        self.root = root
        self.dataset_dir = root

        train = self._load_split("train")
        query = self._load_split("query", camid_offset=0)
        gallery = self._load_split("gallery", camid_offset=1000)

        super().__init__(train, query, gallery, **kwargs)

    def _load_split(self, split: str, camid_offset: int = 0):
        """Return list of (img_path, pid, camid) tuples."""
        split_dir = Path(self.root) / split
        if not split_dir.is_dir():
            return []

        # Discover all identity folders
        pid_folders = sorted([d for d in split_dir.iterdir() if d.is_dir()])

        # Build a global pid map shared across splits
        if not hasattr(self, "_pid_map"):
            self._pid_map = {}
            self._pid_counter = 0

        cam_map = {}
        cam_counter = camid_offset

        data = []
        for folder in pid_folders:
            # Global pid
            folder_name = folder.name
            if folder_name not in self._pid_map:
                self._pid_map[folder_name] = self._pid_counter
                self._pid_counter += 1

            # Camera id from sequence prefix (e.g. SNMOT-060)
            seq_match = re.match(r"(SNMOT-\d+)", folder_name)
            cam_str = seq_match.group(1) if seq_match else folder_name
            if cam_str not in cam_map:
                cam_map[cam_str] = cam_counter
                cam_counter += 1

            pid = self._pid_map[folder_name]
            camid = cam_map[cam_str]

            for img_path in sorted(folder.glob("*.jpg")):
                data.append((str(img_path), pid, camid))

        return data


# ── CLI ──────────────────────────────────────────────────────────────

def parse_args():
    p = argparse.ArgumentParser(description="Fine-tune OSNet on SoccerNet ReID crops.")
    p.add_argument("--dataset-dir", default=str(DEFAULT_DATASET),
                   help="Path to soccernet_reid/ folder.")
    p.add_argument("--model", default="osnet_x0_25",
                   choices=["osnet_x0_25", "osnet_x0_5", "osnet_x0_75", "osnet_x1_0"])
    p.add_argument("--epochs", type=int, default=30)
    p.add_argument("--batch-size", type=int, default=32)
    p.add_argument("--lr", type=float, default=3e-4)
    p.add_argument("--weight-decay", type=float, default=5e-4)
    p.add_argument("--stepsize", type=int, default=15,
                   help="LR schedule step size (epoch at which LR drops by gamma).")
    p.add_argument("--gamma", type=float, default=0.1,
                   help="LR decay factor.")
    p.add_argument("--margin", type=float, default=0.3,
                   help="Triplet loss margin.")
    p.add_argument("--label-smooth", action="store_true", default=True)
    p.add_argument("--save-dir", default=str(DEFAULT_SAVE_DIR),
                   help="Directory to save fine-tuned weights.")
    p.add_argument("--eval-freq", type=int, default=5,
                   help="Evaluate every N epochs.")
    p.add_argument("--num-instances", type=int, default=4,
                   help="Number of instances per identity in a batch (for triplet sampling).")
    p.add_argument("--height", type=int, default=256)
    p.add_argument("--width", type=int, default=128)
    return p.parse_args()


# ── Main ─────────────────────────────────────────────────────────────

def main():
    args = parse_args()
    dataset_dir = Path(args.dataset_dir)

    if not dataset_dir.is_dir():
        raise SystemExit(f"Dataset not found at {dataset_dir}. Run extract_reid_crops.py first.")

    # Quick stat check
    train_dir = dataset_dir / "train"
    if not train_dir.is_dir():
        raise SystemExit(f"train/ folder not found in {dataset_dir}.")
    n_train_ids = len([d for d in train_dir.iterdir() if d.is_dir()])
    print(f"Dataset: {dataset_dir}")
    print(f"  Train IDs: {n_train_ids}")
    if n_train_ids < 2:
        raise SystemExit("Need at least 2 identities to train.")

    use_gpu = torch.cuda.is_available()
    print(f"  GPU: {use_gpu} ({'cuda' if use_gpu else 'cpu'})")

    # Register our custom dataset
    register_image_dataset("soccernet_reid", SoccerNetReID)

    # Build data manager (handles transforms, batching, triplet sampling)
    datamanager = ImageDataManager(
        root=str(dataset_dir),
        sources="soccernet_reid",
        height=args.height,
        width=args.width,
        batch_size_train=args.batch_size,
        batch_size_test=args.batch_size,
        transforms=["random_flip", "random_crop"],
        num_instances=args.num_instances,
        train_sampler="RandomIdentitySampler",
    )

    num_classes = datamanager.num_train_pids
    print(f"  Training classes (unique PIDs): {num_classes}")

    # Build model (pretrained on ImageNet)
    model = reid_models.build_model(
        name=args.model,
        num_classes=num_classes,
        loss="triplet",
        pretrained=True,
        use_gpu=use_gpu,
    )
    if use_gpu:
        model = model.cuda()

    # Build optimizer (use staged LR: lower LR for backbone, higher for new classifier)
    optimizer = reid_optim.build_optimizer(
        model,
        optim="adam",
        lr=args.lr,
        weight_decay=args.weight_decay,
        staged_lr=True,
        new_layers="classifier",
        base_lr_mult=0.1,
    )

    # LR scheduler
    scheduler = reid_optim.build_lr_scheduler(
        optimizer,
        lr_scheduler="single_step",
        stepsize=args.stepsize,
        gamma=args.gamma,
        max_epoch=args.epochs,
    )

    # Build engine (triplet + softmax loss)
    engine = ImageTripletEngine(
        datamanager=datamanager,
        model=model,
        optimizer=optimizer,
        margin=args.margin,
        weight_t=1.0,   # triplet loss weight
        weight_x=1.0,   # softmax loss weight
        scheduler=scheduler,
        use_gpu=use_gpu,
        label_smooth=args.label_smooth,
    )

    # Train
    save_dir = Path(args.save_dir)
    save_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n{'='*60}")
    print(f"Starting fine-tuning: {args.model}")
    print(f"  Epochs: {args.epochs}")
    print(f"  Batch size: {args.batch_size}")
    print(f"  LR: {args.lr} (backbone: {args.lr * 0.1})")
    print(f"  Triplet margin: {args.margin}")
    print(f"  Save to: {save_dir}")
    print(f"{'='*60}\n")

    engine.run(
        max_epoch=args.epochs,
        save_dir=str(save_dir),
        print_freq=20,
        test_only=False,
        eval_freq=args.eval_freq,
    )

    # After training, find the best model and copy it to a known path
    best_model = save_dir / "model" / f"model.pth.tar-{args.epochs}"
    target_path = AI_ROOT / "models" / "reid_finetuned" / f"osnet_x0_25_soccernet.pth"

    if best_model.is_file():
        import shutil
        shutil.copy(str(best_model), str(target_path))
        print(f"\nFine-tuned weights saved to: {target_path}")
    else:
        # find whatever checkpoint exists
        model_dir = save_dir / "model"
        if model_dir.is_dir():
            checkpoints = sorted(model_dir.glob("*.pth*"))
            if checkpoints:
                import shutil
                shutil.copy(str(checkpoints[-1]), str(target_path))
                print(f"\nFine-tuned weights saved to: {target_path}")
            else:
                print(f"\nWARNING: No checkpoint found in {model_dir}")
        else:
            print(f"\nWARNING: Model directory not found: {model_dir}")

    print("Done!")


if __name__ == "__main__":
    main()
