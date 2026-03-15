import argparse
from pathlib import Path
import tempfile

import trackeval


SCRIPT_DIR = Path(__file__).resolve().parent
AI_ROOT = SCRIPT_DIR.parent
GT_FOLDER = AI_ROOT / "datasets" / "SoccerNet" / "tracking" / "train" / "train"
TRACKERS_FOLDER = AI_ROOT / "outputs" / "soccernet_results"
SEQMAP_FILE = SCRIPT_DIR / "data" / "seqmaps" / "soccernet_train.txt"


def build_arg_parser():
    parser = argparse.ArgumentParser(description="Evaluate SoccerNet tracking with TrackEval")
    parser.add_argument(
        "--tracker",
        type=str,
        required=True,
        help="Tracker folder name under outputs/soccernet_results",
    )
    parser.add_argument(
        "--seqmap-file",
        type=str,
        default=None,
        help="Optional seqmap file path. If omitted, script auto-selects based on available tracker files.",
    )
    return parser


def resolve_seqmap(tracker_name: str, seqmap_file: str | None):
    if seqmap_file:
        return Path(seqmap_file), None

    tracker_dir = TRACKERS_FOLDER / tracker_name
    tracker_files = sorted(tracker_dir.glob("SNMOT-*.txt"))
    if not tracker_files:
        return SEQMAP_FILE, None

    available = {p.stem for p in tracker_files}
    default_lines = SEQMAP_FILE.read_text(encoding="utf-8").splitlines() if SEQMAP_FILE.is_file() else []
    default_seqs = [line.strip() for line in default_lines[1:] if line.strip()]
    missing = [seq for seq in default_seqs if seq not in available]

    if not missing and default_seqs:
        return SEQMAP_FILE, None

    tmp = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", suffix=".txt", delete=False)
    tmp.write("names\n")
    for seq in sorted(available):
        tmp.write(f"{seq}\n")
    tmp.flush()
    tmp.close()
    return Path(tmp.name), tmp.name


def main():
    args = build_arg_parser().parse_args()
    tracker_name = args.tracker
    seqmap_file, tmp_seqmap = resolve_seqmap(tracker_name, args.seqmap_file)

    print(f"Evaluating tracker: {tracker_name}")
    print(f"Tracker folder: {TRACKERS_FOLDER / tracker_name}")
    print(f"Seqmap file: {seqmap_file}")

    evaluator_config = trackeval.Evaluator.get_default_eval_config()
    evaluator_config["PRINT_RESULTS"] = True
    evaluator_config["OUTPUT_DETAILED"] = True
    evaluator_config["OUTPUT_SUMMARY"] = True
    evaluator_config["PLOT_CURVES"] = False

    dataset_config = trackeval.datasets.MotChallenge2DBox.get_default_dataset_config()
    dataset_config["GT_FOLDER"] = str(GT_FOLDER)
    dataset_config["TRACKERS_FOLDER"] = str(TRACKERS_FOLDER)
    dataset_config["TRACKERS_TO_EVAL"] = [tracker_name]
    dataset_config["SEQMAP_FILE"] = str(seqmap_file)
    dataset_config["SPLIT_TO_EVAL"] = "train"
    dataset_config["SKIP_SPLIT_FOL"] = True
    dataset_config["TRACKER_SUB_FOLDER"] = ""
    dataset_config["GT_LOC_FORMAT"] = "{gt_folder}/{seq}/gt/gt.txt"
    dataset_config["DO_PREPROC"] = False
    dataset_config["CLASSES_TO_EVAL"] = ["pedestrian"]

    evaluator = trackeval.Evaluator(evaluator_config)
    dataset_list = [trackeval.datasets.MotChallenge2DBox(dataset_config)]
    metrics_list = [
        trackeval.metrics.HOTA({}),
        trackeval.metrics.CLEAR({}),
        trackeval.metrics.Identity({}),
    ]
    try:
        evaluator.evaluate(dataset_list, metrics_list)
    finally:
        if tmp_seqmap:
            Path(tmp_seqmap).unlink(missing_ok=True)


if __name__ == "__main__":
    main()
