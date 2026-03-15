"""
Extract player crops from SoccerNet GT for ReID fine-tuning.

Reads ground-truth bounding boxes and frame images, crops each player,
and organises them into a torchreid-compatible dataset:


"""

import argparse
import random
from pathlib import Path

import cv2
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
DEFAULT_DATA_ROOT = AI_ROOT / "datasets" / "SoccerNet" / "tracking" / "train" / "train"
DEFAULT_OUTPUT = AI_ROOT / "datasets" / "soccernet_reid"


def parse_args():
    p = argparse.ArgumentParser(description="Extract ReID crops from SoccerNet GT.")
    p.add_argument("--data-root", default=str(DEFAULT_DATA_ROOT))
    p.add_argument("--output-dir", default=str(DEFAULT_OUTPUT))
    p.add_argument("--samples-per-id", type=int, default=30,
                   help="Max crops to keep per identity (temporally spread).")
    p.add_argument("--min-height", type=int, default=50,
                   help="Minimum crop height in pixels (skip tiny crops).")
    p.add_argument("--crop-size", type=int, nargs=2, default=[256, 128],
                   help="Resize crops to H W (default: 256 128).")
    p.add_argument("--val-seqs", type=int, default=10,
                   help="Number of sequences held out for query/gallery.")
    p.add_argument("--seed", type=int, default=42)
    return p.parse_args()


def load_gt(gt_path: Path) -> np.ndarray:
    """Load GT file → (N, 10) array.  Columns: frame, id, x, y, w, h, flag, -1, -1, -1."""
    if not gt_path.is_file():
        return np.zeros((0, 10), dtype=np.float32)
    data = np.loadtxt(str(gt_path), delimiter=",", dtype=np.float32)
    if data.ndim == 1:
        data = data.reshape(1, -1)
    # keep only active annotations (flag == 1)
    if data.shape[1] >= 7:
        data = data[data[:, 6] == 1]
    return data


def extract_crops_for_sequence(seq_dir: Path, args, crop_h: int, crop_w: int):
    """Return {pid_str: [(frame_id, crop_bgr), ...]} for one sequence."""
    gt_path = seq_dir / "gt" / "gt.txt"
    img_dir = seq_dir / "img1"
    gt = load_gt(gt_path)
    if gt.shape[0] == 0 or not img_dir.is_dir():
        return {}

    # Group by track ID
    id_to_rows = {}
    for row in gt:
        pid = int(row[1])
        id_to_rows.setdefault(pid, []).append(row)

    results = {}  # {pid_str: [(frame_id, crop), ...]}

    for pid, rows in id_to_rows.items():
        rows = sorted(rows, key=lambda r: r[0])  # sort by frame

        # Sub-sample temporally spread frames
        if len(rows) > args.samples_per_id:
            indices = np.linspace(0, len(rows) - 1, args.samples_per_id, dtype=int)
            rows = [rows[i] for i in indices]

        pid_str = f"{seq_dir.name}_pid{pid:04d}"
        crops = []

        for row in rows:
            frame_id = int(row[0])
            x, y, w, h = row[2], row[3], row[4], row[5]

            if h < args.min_height:
                continue

            img_path = img_dir / f"{frame_id:06d}.jpg"
            if not img_path.is_file():
                continue

            img = cv2.imread(str(img_path))
            if img is None:
                continue

            ih, iw = img.shape[:2]
            x1 = max(0, int(x))
            y1 = max(0, int(y))
            x2 = min(iw, int(x + w))
            y2 = min(ih, int(y + h))

            if x2 - x1 < 10 or y2 - y1 < args.min_height:
                continue

            crop = img[y1:y2, x1:x2]
            crop = cv2.resize(crop, (crop_w, crop_h))
            crops.append((frame_id, crop))

        if len(crops) >= 2:  # need at least 2 images for ReID training
            results[pid_str] = crops

    return results


def save_crops(crops_dict: dict, out_dir: Path):
    """Save {pid_str: [(frame_id, crop), ...]} to disk."""
    saved = 0
    for pid_str, crops in crops_dict.items():
        pid_dir = out_dir / pid_str
        pid_dir.mkdir(parents=True, exist_ok=True)
        for frame_id, crop in crops:
            fname = pid_dir / f"crop_{frame_id:06d}.jpg"
            cv2.imwrite(str(fname), crop)
            saved += 1
    return saved


def main():
    args = parse_args()
    random.seed(args.seed)
    np.random.seed(args.seed)

    data_root = Path(args.data_root)
    output_dir = Path(args.output_dir)
    crop_h, crop_w = args.crop_size

    if not data_root.is_dir():
        raise SystemExit(f"Data root not found: {data_root}")

    seqs = sorted([p for p in data_root.glob("SNMOT-*") if p.is_dir()])
    if not seqs:
        raise SystemExit(f"No sequences found in {data_root}")

    print(f"Found {len(seqs)} sequences")
    print(f"Crop size: {crop_h}x{crop_w}, min height: {args.min_height}px")
    print(f"Samples per ID: {args.samples_per_id}")
    print(f"Val sequences: {args.val_seqs}")

    # Split sequences into train / val
    random.shuffle(seqs)
    val_seqs = set(s.name for s in seqs[:args.val_seqs])
    train_seqs = [s for s in seqs if s.name not in val_seqs]
    val_seq_list = [s for s in seqs if s.name in val_seqs]

    print(f"\nTrain sequences: {len(train_seqs)}")
    print(f"Val sequences:   {len(val_seq_list)}")

    # --- Extract train crops ---
    train_dir = output_dir / "train"
    total_train = 0
    total_train_ids = 0
    for i, seq_dir in enumerate(train_seqs, 1):
        crops = extract_crops_for_sequence(seq_dir, args, crop_h, crop_w)
        n = save_crops(crops, train_dir)
        total_train += n
        total_train_ids += len(crops)
        print(f"[train {i}/{len(train_seqs)}] {seq_dir.name}: {len(crops)} IDs, {n} crops")

    # --- Extract val crops (split each identity into query + gallery) ---
    query_dir = output_dir / "query"
    gallery_dir = output_dir / "gallery"
    total_query = 0
    total_gallery = 0
    total_val_ids = 0

    for i, seq_dir in enumerate(val_seq_list, 1):
        crops = extract_crops_for_sequence(seq_dir, args, crop_h, crop_w)
        for pid_str, pid_crops in crops.items():
            random.shuffle(pid_crops)
            # 1 crop for query, rest for gallery
            n_query = max(1, len(pid_crops) // 5)
            query_crops = pid_crops[:n_query]
            gallery_crops = pid_crops[n_query:]

            nq = save_crops({pid_str: query_crops}, query_dir)
            ng = save_crops({pid_str: gallery_crops}, gallery_dir)
            total_query += nq
            total_gallery += ng
            total_val_ids += 1

        print(f"[val {i}/{len(val_seq_list)}] {seq_dir.name}: {len(crops)} IDs")

    print(f"\n{'='*60}")
    print(f"Dataset created at: {output_dir}")
    print(f"  Train: {total_train_ids} identities, {total_train} crops")
    print(f"  Query: {total_val_ids} identities, {total_query} crops")
    print(f"  Gallery: {total_val_ids} identities, {total_gallery} crops")
    print(f"{'='*60}")


if __name__ == "__main__":
    main()
