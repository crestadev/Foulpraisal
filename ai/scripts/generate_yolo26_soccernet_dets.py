import argparse
from pathlib import Path

import numpy as np
import torch
from ultralytics import YOLO


SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
DEFAULT_DATA_ROOT = AI_ROOT / "datasets" / "SoccerNet" / "tracking" / "train" / "train"
DEFAULT_MODEL = AI_ROOT / "YOLO26" / "model" / "yolo26s.pt"


def parse_args():
    parser = argparse.ArgumentParser(description="Generate SoccerNet MOT detections using YOLO26.")
    parser.add_argument("--model", default=str(DEFAULT_MODEL), help="Path to YOLO26 weights.")
    parser.add_argument("--data-root", default=str(DEFAULT_DATA_ROOT), help="SoccerNet sequence root.")
    parser.add_argument("--seq", action="append", help="Specific sequence name (repeatable), e.g. SNMOT-060.")
    parser.add_argument("--max-seqs", type=int, default=0, help="Limit number of sequences (0 = no limit).")
    parser.add_argument("--max-frames", type=int, default=0, help="Limit frames per sequence (0 = no limit).")
    parser.add_argument("--det-subdir", default="det",
                        help="Detection subfolder name in each sequence (default: 'det' to match tracking runners).")
    parser.add_argument("--conf", type=float, default=0.25, help="Detection confidence threshold.")
    parser.add_argument("--imgsz", type=int, default=960, help="Inference image size.")
    parser.add_argument("--device", default="cpu", help="Ultralytics device (e.g. 0, cpu).")
    parser.add_argument("--person-class", type=int, default=0, help="Class id for person/player.")
    parser.add_argument(
        "--all-classes",
        action="store_true",
        help="Keep all classes instead of only --person-class.",
    )
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing det file if present.")
    return parser.parse_args()


def collect_sequences(data_root: Path, selected_names, max_seqs: int):
    if selected_names:
        seqs = [data_root / name for name in selected_names]
    else:
        seqs = sorted([p for p in data_root.glob("SNMOT-*") if p.is_dir()])
    seqs = [p for p in seqs if p.is_dir()]
    if max_seqs and max_seqs > 0:
        seqs = seqs[:max_seqs]
    return seqs


def get_frame_id(image_path: Path, fallback_index: int):
    stem = image_path.stem
    try:
        return int(stem)
    except ValueError:
        return fallback_index


def sequence_images(seq_dir: Path):
    img_dir = seq_dir / "img1"
    if not img_dir.is_dir():
        return []
    return sorted(img_dir.glob("*.jpg"))


def save_det_file(det_path: Path, rows):
    arr = np.array(rows, dtype=np.float32) if rows else np.zeros((0, 10), dtype=np.float32)
    np.savetxt(
        det_path,
        arr,
        fmt="%.0f,%.0f,%.6f,%.6f,%.6f,%.6f,%.6f,%.0f,%.0f,%.0f",
    )


def run_sequence(model: YOLO, seq_dir: Path, args):
    images = sequence_images(seq_dir)
    if not images:
        print(f"[skip] {seq_dir.name}: no frames in img1/")
        return False
    if args.max_frames and args.max_frames > 0:
        images = images[: args.max_frames]

    det_dir = seq_dir / args.det_subdir
    det_file = det_dir / "det.txt"
    if det_file.exists() and not args.overwrite:
        print(f"[skip] {seq_dir.name}: {det_file} exists (use --overwrite)")
        return False

    rows = []
    device = args.device
    if device != "cpu" and not torch.cuda.is_available():
        print(f"[warn] CUDA unavailable, using cpu for {seq_dir.name}")
        device = "cpu"

    for idx, image_path in enumerate(images, start=1):
        frame_id = get_frame_id(image_path, idx)
        result = model(str(image_path), conf=args.conf, imgsz=args.imgsz, device=device, verbose=False)[0]
        boxes = result.boxes
        if boxes is None or len(boxes) == 0:
            continue

        xyxy = boxes.xyxy.detach().cpu().numpy()
        confs = boxes.conf.detach().cpu().numpy()
        clss = boxes.cls.detach().cpu().numpy().astype(int)

        for box, score, cls_id in zip(xyxy, confs, clss):
            if not args.all_classes and cls_id != args.person_class:
                continue
            x1, y1, x2, y2 = map(float, box)
            w = max(0.0, x2 - x1)
            h = max(0.0, y2 - y1)
            if w <= 0.0 or h <= 0.0:
                continue
            rows.append([frame_id, -1, x1, y1, w, h, float(score), -1, -1, -1])

    det_dir.mkdir(parents=True, exist_ok=True)
    save_det_file(det_file, rows)
    print(f"[ok] {seq_dir.name}: {len(rows)} detections -> {det_file}")
    return True


def main():
    args = parse_args()
    data_root = Path(args.data_root)
    model_path = Path(args.model)

    if not data_root.is_dir():
        raise SystemExit(f"Data root not found: {data_root}")
    if not model_path.is_file():
        raise SystemExit(f"Model not found: {model_path}")

    seqs = collect_sequences(data_root, args.seq, args.max_seqs)
    if not seqs:
        raise SystemExit(f"No sequences found in {data_root}")

    print("=" * 70)
    print("YOLO26 -> SoccerNet MOT detections")
    print("=" * 70)
    print(f"Model: {model_path}")
    print(f"Data root: {data_root}")
    print(f"Sequences: {len(seqs)}")
    print(f"Det subdir: {args.det_subdir}")

    model = YOLO(str(model_path))
    success = 0
    for seq_dir in seqs:
        success += int(run_sequence(model, seq_dir, args))
    print(f"\nDone: {success}/{len(seqs)} sequences processed.")


if __name__ == "__main__":
    main()
