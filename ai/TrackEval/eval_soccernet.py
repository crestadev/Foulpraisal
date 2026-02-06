import argparse
import trackeval

# ============================================================================
# CLI ARGUMENT PARSING
# ============================================================================
parser = argparse.ArgumentParser(description="Evaluate SoccerNet tracking with TrackEval")
parser.add_argument("--tracker", type=str, default="bytetrack_det_app3",
                    help="Tracker folder name under soccernet_results (e.g., bytetrack_det_app_w75_25)")
args = parser.parse_args()

# ============================================================================
# PATHS
# ============================================================================
GT_FOLDER = r"C:\Users\ultra 9\Desktop\FYP\ai\datasets\SoccerNet\tracking\train\train"
TRACKERS_FOLDER = r"C:\Users\ultra 9\Desktop\FYP\ai\outputs\soccernet_results"
SEQMAP_FILE = r"C:\Users\ultra 9\Desktop\FYP\ai\TrackEval\data\seqmaps\soccernet_train.txt"

TRACKER_NAME = args.tracker

print(f"Evaluating tracker: {TRACKER_NAME}")
print(f"Tracker folder: {TRACKERS_FOLDER}\\{TRACKER_NAME}")

# --- Evaluator config ---
evaluator_config = trackeval.Evaluator.get_default_eval_config()
evaluator_config["PRINT_RESULTS"] = True
evaluator_config["OUTPUT_DETAILED"] = True
evaluator_config["OUTPUT_SUMMARY"] = True
evaluator_config["PLOT_CURVES"] = False  # faster

# --- Dataset config ---
dataset_config = trackeval.datasets.MotChallenge2DBox.get_default_dataset_config()
dataset_config["GT_FOLDER"] = GT_FOLDER
dataset_config["TRACKERS_FOLDER"] = TRACKERS_FOLDER
dataset_config["TRACKERS_TO_EVAL"] = [TRACKER_NAME]
dataset_config["SEQMAP_FILE"] = SEQMAP_FILE

# Keep "train" because your seqmap is train list,
# but tell TrackEval NOT to add "/train/" into paths.
dataset_config["SPLIT_TO_EVAL"] = "train"
dataset_config["SKIP_SPLIT_FOL"] = True

# CRITICAL: your tracker result files are directly inside:
# TRACKERS_FOLDER / TRACKER_NAME / SNMOT-xxx.txt
dataset_config["TRACKER_SUB_FOLDER"] = ""

# SoccerNet GT location:
dataset_config["GT_LOC_FORMAT"] = "{gt_folder}/{seq}/gt/gt.txt"

# SoccerNet uses -1 placeholders in extra columns; MOT preprocessing expects valid classes.
# Disable preprocessing to avoid "invalid gt classes: -1".
dataset_config["DO_PREPROC"] = False

# (Optional) Keep a single dummy class name to satisfy TrackEval interface
dataset_config["CLASSES_TO_EVAL"] = ["pedestrian"]

evaluator = trackeval.Evaluator(evaluator_config)
dataset_list = [trackeval.datasets.MotChallenge2DBox(dataset_config)]
metrics_list = [
    trackeval.metrics.HOTA({}),
    trackeval.metrics.CLEAR({}),
    trackeval.metrics.Identity({})
]

evaluator.evaluate(dataset_list, metrics_list)
