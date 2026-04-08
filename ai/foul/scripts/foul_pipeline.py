"""
Foul Candidate Pipeline — Full Match → Ranked Foul Candidates.

Unified CLI that chains:
  1. Candidate incident extraction (sliding window over match video)
  2. V7b batch scoring on extracted clips
  3. Merged ranked output

Modes:
  extract  — extract candidate clips only
  score    — score an existing folder of clips only
  full     — extract + score end-to-end

Usage
=====
    cd ai/foul

    # Full pipeline: extract + score
    python -m scripts.foul_pipeline full --video match.mp4

    # Extract only
    python -m scripts.foul_pipeline extract --video match.mp4

    # Score only (on pre-extracted clips folder)
    python -m scripts.foul_pipeline score --clips path/to/clips/

    # Full with custom params
    python -m scripts.foul_pipeline full --video match.mp4 --window 4 --stride 2 --threshold 0.5
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional

# ── paths ──────────────────────────────────────────────────────────────
FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.utils import get_logger
from scripts.candidate_extractor import extract_candidates, probe_video
from scripts.batch_scorer import run_batch

logger = get_logger(__name__)

# ── defaults ───────────────────────────────────────────────────────────
DEFAULT_WINDOW = 3.0
DEFAULT_STRIDE = 1.5
DEFAULT_THRESHOLD = 0.5
DEFAULT_CONFIG = str(FOUL_ROOT / "configs" / "v7b_attn.yaml")
DEFAULT_CHECKPOINT = str(FOUL_ROOT.parent / "using_models" / "foul" / "v7c_best.pt")


# ── merge extraction metadata into score results ──────────────────────

def merge_results(
    extraction_meta: Dict,
    score_results: List[Dict],
) -> List[Dict]:
    """Merge extraction metadata (timestamps, source) into scored results.

    Returns a new list of result dicts with all fields from both sources.
    """
    # Build lookup: incident_id → extraction candidate metadata
    cand_lookup = {}
    for cand in extraction_meta.get("candidates", []):
        cand_lookup[cand["incident_id"]] = cand

    merged: List[Dict] = []
    for sr in score_results:
        iid = sr["incident_id"]
        cand = cand_lookup.get(iid, {})

        record = {
            "incident_id": iid,
            "source_video": cand.get("source_video", extraction_meta.get("source_video")),
            "start_time_s": cand.get("start_time_s"),
            "end_time_s": cand.get("end_time_s"),
            "duration_s": cand.get("duration_s"),
            "clip_path": sr.get("clip_paths", [None])[0] if sr.get("clip_paths") else None,
            "predicted_label": sr.get("label"),
            "prob_foul": sr.get("prob_foul"),
            "prob_no_foul": sr.get("prob_no_foul"),
            "logit": sr.get("logit"),
            "threshold": sr.get("threshold"),
            "model": sr.get("model"),
            "config": sr.get("config"),
            "checkpoint": sr.get("checkpoint"),
            "num_views_used": sr.get("num_views_used"),
            "inference_time_s": sr.get("inference_time_s"),
            "extraction_status": cand.get("status"),
            "scoring_status": sr.get("status"),
            "status": "ok" if sr.get("status") == "ok" and cand.get("status") == "ok" else "partial",
            "error": sr.get("error") or cand.get("error"),
        }
        merged.append(record)

    # Sort by prob_foul descending, failed stuff at the end
    merged.sort(
        key=lambda r: r["prob_foul"] if r["prob_foul"] is not None else -1.0,
        reverse=True,
    )
    return merged


# ── output writers ────────────────────────────────────────────────────

def write_merged_json(results: List[Dict], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)


def write_merged_csv(results: List[Dict], path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if not results:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write("")
        return
    fieldnames = list(results[0].keys())
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in results:
            writer.writerow(row)


def write_run_summary(
    results: List[Dict],
    extraction_meta: Optional[Dict],
    run_dir: str,
    total_time: float,
) -> None:
    path = os.path.join(run_dir, "run_summary.txt")
    os.makedirs(os.path.dirname(path), exist_ok=True)

    scored = [r for r in results if r.get("scoring_status") in ("ok", "partial")]
    failed = [r for r in results if r.get("scoring_status") == "failed"]
    fouls = [r for r in scored if r.get("predicted_label") == "foul"]

    with open(path, "w", encoding="utf-8") as f:
        f.write("Foul Candidate Pipeline — Run Summary\n")
        f.write("=" * 60 + "\n\n")

        if extraction_meta:
            vi = extraction_meta.get("video_info") or {}
            f.write(f"Source video:    {extraction_meta.get('source_video', 'N/A')}\n")
            f.write(f"Video duration:  {vi.get('duration_s', 'N/A')}s\n")
            f.write(f"Video FPS:       {vi.get('fps', 'N/A')}\n")
            ep = extraction_meta.get("extraction_params", {})
            f.write(f"Window:          {ep.get('window_s', 'N/A')}s\n")
            f.write(f"Stride:          {ep.get('stride_s', 'N/A')}s\n")
            f.write(f"Clips extracted: {extraction_meta.get('summary', {}).get('extracted', 'N/A')}\n\n")

        f.write(f"Total candidates:   {len(results)}\n")
        f.write(f"Successfully scored: {len(scored)}\n")
        f.write(f"Failed:              {len(failed)}\n")
        f.write(f"Predicted fouls:     {len(fouls)}\n")
        f.write(f"Total pipeline time: {total_time:.1f}s\n\n")

        if scored:
            probs = [r["prob_foul"] for r in scored if r["prob_foul"] is not None]
            if probs:
                f.write(f"Prob range:  [{min(probs):.4f}, {max(probs):.4f}]\n\n")

            f.write(f"{'Rank':<5} {'Incident':<14} {'Time':<14} {'Label':<10} {'P(foul)':<10} {'Status'}\n")
            f.write("-" * 65 + "\n")
            for i, r in enumerate(scored, 1):
                time_range = f"{r.get('start_time_s', '?')}-{r.get('end_time_s', '?')}s"
                f.write(
                    f"{i:<5} {r['incident_id']:<14} {time_range:<14} "
                    f"{r.get('predicted_label', 'N/A'):<10} "
                    f"{r['prob_foul']:<10.4f} {r.get('scoring_status', '?')}\n"
                )

        if failed:
            f.write(f"\nFailed candidates:\n")
            for r in failed:
                f.write(f"  {r['incident_id']}: {r.get('error', 'unknown')}\n")


# ── pipeline modes ────────────────────────────────────────────────────

def run_extract(
    video_path: str,
    output_dir: str,
    window_s: float,
    stride_s: float,
    max_candidates: Optional[int] = None,
) -> Dict:
    """Run extraction only."""
    return extract_candidates(
        video_path=video_path,
        output_dir=output_dir,
        window_s=window_s,
        stride_s=stride_s,
        max_candidates=max_candidates,
    )


def run_score(
    clips_dir: str,
    output_dir: str,
    config_path: str = DEFAULT_CONFIG,
    checkpoint_path: str = DEFAULT_CHECKPOINT,
    threshold: float = DEFAULT_THRESHOLD,
) -> List[Dict]:
    """Run scoring only on a pre-extracted clips folder."""
    return run_batch(
        input_dir=clips_dir,
        output_dir=output_dir,
        config_path=config_path,
        checkpoint_path=checkpoint_path,
        threshold=threshold,
    )


def run_full(
    video_path: str,
    output_dir: str,
    window_s: float = DEFAULT_WINDOW,
    stride_s: float = DEFAULT_STRIDE,
    max_candidates: Optional[int] = None,
    config_path: str = DEFAULT_CONFIG,
    checkpoint_path: str = DEFAULT_CHECKPOINT,
    threshold: float = DEFAULT_THRESHOLD,
) -> Dict:
    """Run full pipeline: extract → score → merge.

    Returns dict with extraction_meta, score_results, merged_results.
    """
    t_start = time.time()

    # Phase 1: Extract
    print("PROGRESS:initialising:0:0:Initialising foul review pipeline", flush=True)
    logger.info("=" * 60)
    logger.info("PHASE 1: Candidate Extraction")
    logger.info("=" * 60)
    print("PROGRESS:extraction:0:0:Starting candidate extraction", flush=True)
    extraction_meta = extract_candidates(
        video_path=video_path,
        output_dir=output_dir,
        window_s=window_s,
        stride_s=stride_s,
        max_candidates=max_candidates,
    )

    if extraction_meta["summary"]["extracted"] == 0:
        logger.warning("No clips extracted — skipping scoring phase")
        total_time = time.time() - t_start
        empty_merged: List[Dict] = []
        write_merged_json(empty_merged, os.path.join(output_dir, "pipeline_results.json"))
        write_merged_csv(empty_merged, os.path.join(output_dir, "pipeline_results.csv"))
        write_run_summary(empty_merged, extraction_meta, output_dir, total_time)
        return {
            "extraction_meta": extraction_meta,
            "score_results": [],
            "merged_results": empty_merged,
        }

    # Phase 2: Score
    clips_dir = os.path.join(output_dir, "clips")
    score_output_dir = os.path.join(output_dir, "scoring")

    logger.info("")
    logger.info("=" * 60)
    logger.info("PHASE 2: V7b Batch Scoring")
    logger.info("=" * 60)
    print(f"PROGRESS:scoring:0:{extraction_meta['summary']['extracted']}:Loading scoring model", flush=True)
    score_results = run_batch(
        input_dir=clips_dir,
        output_dir=score_output_dir,
        config_path=config_path,
        checkpoint_path=checkpoint_path,
        threshold=threshold,
    )

    # Phase 3: Merge
    print(f"PROGRESS:finalising:0:0:Merging and finalising results", flush=True)
    logger.info("")
    logger.info("=" * 60)
    logger.info("PHASE 3: Merging Results")
    logger.info("=" * 60)
    merged = merge_results(extraction_meta, score_results)

    total_time = time.time() - t_start

    # Write merged outputs
    write_merged_json(merged, os.path.join(output_dir, "pipeline_results.json"))
    write_merged_csv(merged, os.path.join(output_dir, "pipeline_results.csv"))
    write_run_summary(merged, extraction_meta, output_dir, total_time)

    scored_ok = sum(1 for r in merged if r.get("scoring_status") in ("ok", "partial"))
    fouls = sum(1 for r in merged if r.get("predicted_label") == "foul")
    logger.info("Merged %d results: %d scored, %d fouls", len(merged), scored_ok, fouls)
    logger.info("Pipeline complete in %.1fs", total_time)
    logger.info("Outputs: %s", output_dir)
    print("PROGRESS:completed:0:0:Foul review complete", flush=True)

    return {
        "extraction_meta": extraction_meta,
        "score_results": score_results,
        "merged_results": merged,
    }


# ── CLI ───────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="Foul Candidate Pipeline — Full Match to Ranked Foul Candidates",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Modes:
  extract  — Extract candidate clips from a match video
  score    — Score an existing folder of candidate clips
  full     — Extract + Score end-to-end

Examples:
  python -m scripts.foul_pipeline full --video match.mp4
  python -m scripts.foul_pipeline extract --video match.mp4 --window 4 --stride 2
  python -m scripts.foul_pipeline score --clips extracted/clips/
  python -m scripts.foul_pipeline full --video match.mp4 --max-candidates 10
        """,
    )
    parser.add_argument("mode", choices=["extract", "score", "full"],
                        help="Pipeline mode")
    parser.add_argument("--video", type=str, default=None,
                        help="Path to full match video (required for extract/full)")
    parser.add_argument("--clips", type=str, default=None,
                        help="Path to pre-extracted clips folder (required for score)")
    parser.add_argument("--output", type=str, default=None,
                        help="Output directory (default: auto-timestamped)")
    parser.add_argument("--window", type=float, default=DEFAULT_WINDOW,
                        help=f"Window length in seconds (default: {DEFAULT_WINDOW})")
    parser.add_argument("--stride", type=float, default=DEFAULT_STRIDE,
                        help=f"Stride in seconds (default: {DEFAULT_STRIDE})")
    parser.add_argument("--max-candidates", type=int, default=None,
                        help="Max candidates to extract (for testing)")
    parser.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD,
                        help=f"Foul threshold (default: {DEFAULT_THRESHOLD})")
    parser.add_argument("--config", type=str, default=DEFAULT_CONFIG,
                        help="V7b config path")
    parser.add_argument("--checkpoint", type=str, default=DEFAULT_CHECKPOINT,
                        help="V7b checkpoint path")
    args = parser.parse_args()

    # Resolve output directory
    if args.output:
        output_dir = args.output
    else:
        ts = time.strftime("%Y%m%d_%H%M%S")
        output_dir = str(FOUL_ROOT / "outputs_v7" / "pipeline_runs" / ts)

    # ── extract mode ──
    if args.mode == "extract":
        if not args.video:
            parser.error("--video is required for extract mode")
        result = run_extract(
            video_path=args.video,
            output_dir=output_dir,
            window_s=args.window,
            stride_s=args.stride,
            max_candidates=args.max_candidates,
        )
        _print_extract_summary(result, output_dir)

    # ── score mode ──
    elif args.mode == "score":
        clips_dir = args.clips
        if not clips_dir:
            parser.error("--clips is required for score mode")
        results = run_score(
            clips_dir=clips_dir,
            output_dir=output_dir,
            config_path=args.config,
            checkpoint_path=args.checkpoint,
            threshold=args.threshold,
        )
        _print_score_summary(results, output_dir, args.threshold)

    # ── full mode ──
    elif args.mode == "full":
        if not args.video:
            parser.error("--video is required for full mode")
        result = run_full(
            video_path=args.video,
            output_dir=output_dir,
            window_s=args.window,
            stride_s=args.stride,
            max_candidates=args.max_candidates,
            config_path=args.config,
            checkpoint_path=args.checkpoint,
            threshold=args.threshold,
        )
        _print_full_summary(result, output_dir, args.threshold)


def _print_extract_summary(result: Dict, output_dir: str):
    s = result["summary"]
    print(f"\n{'='*55}")
    print(f"  Extraction Complete")
    print(f"{'='*55}")
    print(f"  Clips extracted: {s['extracted']}/{s['total']}")
    print(f"  Failed:          {s['failed']}")
    print(f"  Output:          {output_dir}")
    print(f"{'='*55}")


def _print_score_summary(results: List[Dict], output_dir: str, threshold: float):
    scored = [r for r in results if r.get("status") in ("ok", "partial")]
    fouls = [r for r in scored if r.get("label") == "foul"]
    print(f"\n{'='*55}")
    print(f"  Scoring Complete")
    print(f"{'='*55}")
    print(f"  Scored:          {len(scored)}/{len(results)}")
    print(f"  Predicted fouls: {len(fouls)}")
    print(f"  Threshold:       {threshold}")
    if scored:
        probs = [r["prob_foul"] for r in scored if r["prob_foul"] is not None]
        if probs:
            print(f"  Prob range:      [{min(probs):.4f}, {max(probs):.4f}]")
    print(f"  Output:          {output_dir}")
    print(f"{'='*55}")


def _print_full_summary(result: Dict, output_dir: str, threshold: float):
    merged = result["merged_results"]
    ext = result["extraction_meta"]
    scored = [r for r in merged if r.get("scoring_status") in ("ok", "partial")]
    fouls = [r for r in scored if r.get("predicted_label") == "foul"]

    print(f"\n{'='*55}")
    print(f"  Full Pipeline Complete")
    print(f"{'='*55}")
    print(f"  Source:          {ext.get('source_video', 'N/A')}")
    vi = ext.get("video_info", {})
    print(f"  Duration:        {vi.get('duration_s', '?')}s")
    print(f"  Clips extracted: {ext['summary']['extracted']}")
    print(f"  Scored:          {len(scored)}")
    print(f"  Predicted fouls: {len(fouls)}")
    print(f"  Threshold:       {threshold}")
    if scored:
        probs = [r["prob_foul"] for r in scored if r["prob_foul"] is not None]
        if probs:
            print(f"  Prob range:      [{min(probs):.4f}, {max(probs):.4f}]")
    if fouls:
        print(f"\n  Top foul candidates:")
        for r in fouls[:5]:
            print(f"    {r['incident_id']}  {r['start_time_s']}–{r['end_time_s']}s  P={r['prob_foul']:.4f}")
    print(f"\n  Output:          {output_dir}")
    print(f"{'='*55}")


if __name__ == "__main__":
    main()
