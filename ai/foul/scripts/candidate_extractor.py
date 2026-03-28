"""
Candidate Incident Extractor for Foul Detection Pipeline.

Takes a full match video, splits it into overlapping short windows
(candidate incident clips), and saves them to a clean output folder
with metadata. Designed to feed directly into the V7b batch scorer.

Strategy: Sliding Window
========================
- Deterministic sliding window over the full match video
- Window length: configurable (default 3s)
- Stride: configurable (default 1.5s)
- Each window becomes one candidate incident clip
- Clips named with zero-padded IDs and start/end timestamps

This is the minimum viable incident proposal — acceptable as a first
standalone bridge. It does NOT claim to be a perfect foul detector.

Output
======
- ``<output_dir>/clips/``             — extracted .mp4 clip files
- ``<output_dir>/extraction_meta.json`` — metadata for all candidates

Usage
=====
    cd ai/foul
    python -m scripts.candidate_extractor --video path/to/match.mp4
    python -m scripts.candidate_extractor --video match.mp4 --window 3 --stride 1.5
    python -m scripts.candidate_extractor --video match.mp4 --output my_run/
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional

import cv2

# ── paths ──────────────────────────────────────────────────────────────
FOUL_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(FOUL_ROOT))

from src.utils import get_logger

logger = get_logger(__name__)


# ── video probe ────────────────────────────────────────────────────────

def probe_video(video_path: str) -> Optional[Dict]:
    """Read video metadata without decoding frames.

    Returns dict with fps, frame_count, duration_s, width, height
    or None if the video can't be opened.
    Uses ffprobe as fallback for containers (e.g. WebM) where OpenCV
    reports unreliable frame counts.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return _ffprobe_fallback(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    cap.release()
    if fps <= 0 or frame_count <= 0:
        return _ffprobe_fallback(video_path)
    return {
        "fps": fps,
        "frame_count": frame_count,
        "duration_s": round(frame_count / fps, 3),
        "width": width,
        "height": height,
    }


def _ffprobe_fallback(video_path: str) -> Optional[Dict]:
    """Use ffprobe to get video metadata when OpenCV fails."""
    import subprocess, json as _json
    try:
        cmd = [
            "ffprobe", "-v", "quiet",
            "-print_format", "json",
            "-show_format", "-show_streams",
            video_path,
        ]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
        if out.returncode != 0:
            return None
        data = _json.loads(out.stdout)
        vstream = next(
            (s for s in data.get("streams", []) if s.get("codec_type") == "video"),
            None,
        )
        if not vstream:
            return None
        width = int(vstream.get("width", 0))
        height = int(vstream.get("height", 0))
        # Try to get fps from r_frame_rate (e.g. "30/1")
        fps = 0.0
        rfr = vstream.get("r_frame_rate", "")
        if "/" in rfr:
            num, den = rfr.split("/", 1)
            if float(den) > 0:
                fps = float(num) / float(den)
        # Duration: prefer stream duration, then format duration, then tags
        dur = float(vstream.get("duration") or 0)
        if dur <= 0:
            dur = float(data.get("format", {}).get("duration") or 0)
        if dur <= 0:
            tag_dur = vstream.get("tags", {}).get("DURATION", "")
            if tag_dur:
                dur = _parse_tag_duration(tag_dur)
        # Last resort: seek-based duration probe
        if dur <= 0:
            dur = _probe_duration_by_seek(video_path)
        if fps <= 0 or dur <= 0 or width <= 0:
            return None
        frame_count = int(round(dur * fps))
        return {
            "fps": fps,
            "frame_count": frame_count,
            "duration_s": round(dur, 3),
            "width": width,
            "height": height,
        }
    except Exception:
        return None


def _parse_tag_duration(tag: str) -> float:
    """Parse HH:MM:SS.mmm tag format to seconds."""
    try:
        parts = tag.strip().split(":")
        if len(parts) == 3:
            return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
    except (ValueError, IndexError):
        pass
    return 0.0


def _probe_duration_by_seek(video_path: str) -> float:
    """Get duration by asking ffprobe to read the whole file (slow but works for WebM)."""
    import subprocess
    try:
        cmd = [
            "ffprobe", "-v", "error",
            "-read_intervals", "99999%+#1",
            "-select_streams", "v:0",
            "-show_entries", "packet=pts_time",
            "-of", "csv=p=0",
            video_path,
        ]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if out.returncode != 0 or not out.stdout.strip():
            # Fallback: full packet scan for last pts
            cmd2 = [
                "ffprobe", "-v", "error",
                "-select_streams", "v:0",
                "-show_entries", "format_tags=DURATION:stream_tags=DURATION",
                "-show_entries", "packet=pts_time",
                "-of", "csv=p=0",
                video_path,
            ]
            out = subprocess.run(cmd2, capture_output=True, text=True, timeout=60)
        lines = [l.strip() for l in out.stdout.strip().split("\n") if l.strip()]
        if lines:
            return float(lines[-1])
    except Exception:
        pass
    return 0.0


# ── window planning ───────────────────────────────────────────────────

def plan_windows(
    duration_s: float,
    window_s: float = 3.0,
    stride_s: float = 1.5,
) -> List[Dict]:
    """Generate candidate windows (start, end) over the video duration.

    Returns list of dicts with start_s, end_s, duration_s, incident_id.
    """
    windows: List[Dict] = []
    start = 0.0
    idx = 0
    while start + window_s <= duration_s + 0.01:  # small tolerance for float
        end = min(start + window_s, duration_s)
        actual_dur = round(end - start, 3)
        if actual_dur < 0.5:  # skip tiny trailing windows
            break
        windows.append({
            "incident_id": f"cand_{idx:04d}",
            "start_s": round(start, 3),
            "end_s": round(end, 3),
            "duration_s": actual_dur,
        })
        idx += 1
        start += stride_s
    # Handle trailing partial window if it has meaningful length
    if start < duration_s:
        remaining = duration_s - start
        if remaining >= 1.0:  # at least 1 second
            windows.append({
                "incident_id": f"cand_{idx:04d}",
                "start_s": round(start, 3),
                "end_s": round(duration_s, 3),
                "duration_s": round(remaining, 3),
            })
    return windows


# ── clip extraction ───────────────────────────────────────────────────

def extract_clip(
    video_path: str,
    start_s: float,
    end_s: float,
    output_path: str,
    fps: float,
) -> Dict:
    """Extract a single clip from video_path[start_s:end_s] and write to output_path.

    Uses ffmpeg for reliable container support (including WebM).
    Falls back to OpenCV if ffmpeg is unavailable.
    Returns a status dict with status ("ok" or "failed") and error message.
    """
    import subprocess, shutil

    duration = end_s - start_s
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    # Prefer ffmpeg for reliable cross-container clip extraction
    if shutil.which("ffmpeg"):
        try:
            cmd = [
                "ffmpeg", "-y",
                "-ss", f"{start_s:.3f}",
                "-i", video_path,
                "-t", f"{duration:.3f}",
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23",
                "-an",
                "-loglevel", "error",
                output_path,
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            if result.returncode == 0 and os.path.exists(output_path) and os.path.getsize(output_path) > 0:
                return {"status": "ok", "frames_written": int(round(duration * fps))}
            error_msg = result.stderr.strip() or "ffmpeg returned empty output"
            # Clean up if failed
            if os.path.exists(output_path):
                os.remove(output_path)
            return {"status": "failed", "error": f"ffmpeg: {error_msg}"}
        except subprocess.TimeoutExpired:
            if os.path.exists(output_path):
                os.remove(output_path)
            return {"status": "failed", "error": "ffmpeg timed out"}
        except Exception as e:
            # Fall through to OpenCV
            logger.debug("ffmpeg failed, falling back to OpenCV: %s", e)

    # OpenCV fallback
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return {"status": "failed", "error": "cannot open source video"}

    src_fps = cap.get(cv2.CAP_PROP_FPS)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    start_frame = int(start_s * src_fps)
    end_frame = int(end_s * src_fps)

    cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)

    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(output_path, fourcc, src_fps, (width, height))
    if not writer.isOpened():
        cap.release()
        return {"status": "failed", "error": f"cannot create output writer for {output_path}"}

    frames_written = 0
    try:
        for frame_idx in range(start_frame, end_frame):
            ret, frame = cap.read()
            if not ret:
                break
            writer.write(frame)
            frames_written += 1
    except Exception as e:
        cap.release()
        writer.release()
        return {"status": "failed", "error": str(e)}

    cap.release()
    writer.release()

    if frames_written == 0:
        if os.path.exists(output_path):
            os.remove(output_path)
        return {"status": "failed", "error": "no frames written"}

    return {"status": "ok", "frames_written": frames_written}


# ── main extraction pipeline ─────────────────────────────────────────

def extract_candidates(
    video_path: str,
    output_dir: str,
    window_s: float = 3.0,
    stride_s: float = 1.5,
    max_candidates: Optional[int] = None,
) -> Dict:
    """Extract candidate incident clips from a full match video.

    Args:
        video_path: path to full match video
        output_dir: base output directory
        window_s: candidate window length in seconds
        stride_s: stride between consecutive windows
        max_candidates: optional cap on number of candidates (for testing)

    Returns:
        dict with:
            source_video, video_info, extraction_params,
            candidates (list of metadata dicts),
            summary (counts)
    """
    video_path = str(Path(video_path).resolve())
    clips_dir = os.path.join(output_dir, "clips")
    os.makedirs(clips_dir, exist_ok=True)

    # Probe video
    info = probe_video(video_path)
    if info is None:
        logger.error("Cannot open or probe video: %s", video_path)
        result = {
            "source_video": video_path,
            "video_info": None,
            "extraction_params": {"window_s": window_s, "stride_s": stride_s},
            "candidates": [],
            "summary": {"total": 0, "extracted": 0, "failed": 0},
        }
        meta_path = os.path.join(output_dir, "extraction_meta.json")
        _write_json(result, meta_path)
        return result

    logger.info(
        "Source video: %s (%.1fs, %.0f fps, %dx%d)",
        video_path, info["duration_s"], info["fps"],
        info["width"], info["height"],
    )

    # Plan windows
    windows = plan_windows(info["duration_s"], window_s, stride_s)
    if max_candidates and len(windows) > max_candidates:
        windows = windows[:max_candidates]

    logger.info(
        "Planned %d candidate windows (window=%.1fs, stride=%.1fs)",
        len(windows), window_s, stride_s,
    )

    # Extract each clip
    candidates: List[Dict] = []
    t_start = time.time()

    for i, win in enumerate(windows):
        clip_name = f"{win['incident_id']}.mp4"
        clip_path = os.path.join(clips_dir, clip_name)

        t0 = time.time()
        result = extract_clip(
            video_path, win["start_s"], win["end_s"], clip_path, info["fps"],
        )
        elapsed = time.time() - t0

        # Emit structured progress for backend consumption
        print(f"PROGRESS:extraction:{i + 1}:{len(windows)}:Extracting clip {i + 1}/{len(windows)}", flush=True)

        candidate = {
            "incident_id": win["incident_id"],
            "source_video": video_path,
            "start_time_s": win["start_s"],
            "end_time_s": win["end_s"],
            "duration_s": win["duration_s"],
            "clip_path": str(Path(clip_path).resolve()) if result["status"] == "ok" else None,
            "clip_path_relative": os.path.join("clips", clip_name) if result["status"] == "ok" else None,
            "frames_written": result.get("frames_written", 0),
            "status": result["status"],
            "error": result.get("error"),
            "extraction_time_s": round(elapsed, 3),
        }
        candidates.append(candidate)

        status_str = "OK" if result["status"] == "ok" else "FAIL"
        logger.info(
            "[%d/%d] %s  %.1f–%.1fs  frames=%d  %.2fs  %s",
            i + 1, len(windows), win["incident_id"],
            win["start_s"], win["end_s"],
            result.get("frames_written", 0),
            elapsed, status_str,
        )

    total_time = time.time() - t_start
    extracted = sum(1 for c in candidates if c["status"] == "ok")
    failed = sum(1 for c in candidates if c["status"] == "failed")

    logger.info(
        "Extraction complete: %d/%d clips in %.1fs (%d failed)",
        extracted, len(candidates), total_time, failed,
    )

    output = {
        "source_video": video_path,
        "video_info": info,
        "extraction_params": {
            "window_s": window_s,
            "stride_s": stride_s,
            "max_candidates": max_candidates,
        },
        "candidates": candidates,
        "summary": {
            "total": len(candidates),
            "extracted": extracted,
            "failed": failed,
            "total_time_s": round(total_time, 2),
        },
    }

    # Write metadata
    meta_path = os.path.join(output_dir, "extraction_meta.json")
    _write_json(output, meta_path)
    logger.info("Metadata written to: %s", meta_path)

    return output


def _write_json(data: dict, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


# ── CLI ───────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="Candidate Incident Extractor — Sliding Window",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python -m scripts.candidate_extractor --video match.mp4
  python -m scripts.candidate_extractor --video match.mp4 --window 3 --stride 1.5
  python -m scripts.candidate_extractor --video match.mp4 --output my_run/ --max-candidates 20
        """,
    )
    parser.add_argument("--video", type=str, required=True,
                        help="Path to full match video")
    parser.add_argument("--output", type=str, default=None,
                        help="Output directory (default: outputs_v7/pipeline_runs/<timestamp>/)")
    parser.add_argument("--window", type=float, default=3.0,
                        help="Candidate window length in seconds (default: 3.0)")
    parser.add_argument("--stride", type=float, default=1.5,
                        help="Stride between windows in seconds (default: 1.5)")
    parser.add_argument("--max-candidates", type=int, default=None,
                        help="Maximum number of candidates to extract (for testing)")
    args = parser.parse_args()

    output_dir = args.output
    if output_dir is None:
        ts = time.strftime("%Y%m%d_%H%M%S")
        output_dir = str(FOUL_ROOT / "outputs_v7" / "pipeline_runs" / ts)

    result = extract_candidates(
        video_path=args.video,
        output_dir=output_dir,
        window_s=args.window,
        stride_s=args.stride,
        max_candidates=args.max_candidates,
    )

    print(f"\nExtraction Summary")
    print(f"{'='*45}")
    print(f"  Source:    {args.video}")
    print(f"  Clips:     {result['summary']['extracted']}/{result['summary']['total']} extracted")
    print(f"  Failed:    {result['summary']['failed']}")
    print(f"  Output:    {output_dir}")
    print(f"{'='*45}")


if __name__ == "__main__":
    main()
