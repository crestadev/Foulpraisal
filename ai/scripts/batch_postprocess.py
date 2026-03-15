import argparse
import sys
from pathlib import Path


SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
RESULTS_ROOT = AI_ROOT / "outputs" / "soccernet_results"

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from postprocess_tracks import process_file


def find_input_folders(base_dir: Path):
    if not base_dir.is_dir():
        return []
    folders = []
    for folder in sorted(p for p in base_dir.iterdir() if p.is_dir()):
        if folder.name.endswith("_post"):
            continue
        if folder.name.lower() in {"artifacts", "charts"}:
            continue
        if list(folder.glob("SNMOT-*.txt")):
            folders.append(folder)
    return folders


def main():
    parser = argparse.ArgumentParser(description="Batch post-process MOT tracker outputs.")
    parser.add_argument("--base-dir", default=str(RESULTS_ROOT), help="Root results directory.")
    parser.add_argument("--suffix", default="_post", help="Suffix for output folders.")
    parser.add_argument("--folders", nargs="*", help="Optional folder names under --base-dir.")
    parser.add_argument("--max-interp-gap", type=int, default=5)
    parser.add_argument("--max-merge-gap", type=int, default=15)
    parser.add_argument("--min-merge-iou", type=float, default=0.5)
    parser.add_argument("--no-interpolate", action="store_true")
    parser.add_argument("--no-merge", action="store_true")
    args = parser.parse_args()

    base_dir = Path(args.base_dir)
    if args.folders:
        input_folders = [base_dir / name for name in args.folders]
    else:
        input_folders = find_input_folders(base_dir)

    if not input_folders:
        print(f"No eligible input folders found in {base_dir}")
        return

    total_files = 0
    for input_dir in input_folders:
        if not input_dir.is_dir():
            print(f"[skip] missing folder: {input_dir}")
            continue
        mot_files = sorted(input_dir.glob("SNMOT-*.txt"))
        if not mot_files:
            print(f"[skip] no MOT files in {input_dir}")
            continue

        output_dir = input_dir.parent / f"{input_dir.name}{args.suffix}"
        output_dir.mkdir(parents=True, exist_ok=True)
        print(f"\n[{input_dir.name}] -> {output_dir.name}")

        for mot_file in mot_files:
            out_file = output_dir / mot_file.name
            stats = process_file(
                str(mot_file),
                str(out_file),
                interpolate=not args.no_interpolate,
                merge=not args.no_merge,
                max_interp_gap=args.max_interp_gap,
                max_merge_gap=args.max_merge_gap,
                min_merge_iou=args.min_merge_iou,
            )
            total_files += 1
            print(
                f"  {mot_file.name}: det {stats['input_dets']}->{stats['output_dets']}, "
                f"ids {stats['input_ids']}->{stats['output_ids']}"
            )

    print(f"\nDone. Processed {total_files} files.")


if __name__ == "__main__":
    main()
