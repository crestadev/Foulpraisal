"""Post-process MOT tracking outputs with merge + interpolation."""

import numpy as np
from collections import defaultdict
from pathlib import Path
from typing import Dict, Optional

from mot_io import load_mot_detections


# Alias: postprocess uses the same loader as the tracking scripts.
# save_mot_file is kept here because it uses row-by-row int-formatting
# (frame & ID as ints) which differs from mot_io.save_mot_rows.
load_mot_file = load_mot_detections


def save_mot_file(path: str, data: np.ndarray):
    """Save numpy array to MOT format file."""
    path_obj = Path(path)
    path_obj.parent.mkdir(parents=True, exist_ok=True)
    with open(path_obj, "w", encoding="utf-8") as f:
        for row in data:
            line = (
                f"{int(row[0])},{int(row[1])},{row[2]:.6f},{row[3]:.6f},"
                f"{row[4]:.6f},{row[5]:.6f},{row[6]:.6f},{int(row[7])},"
                f"{int(row[8])},{int(row[9])}"
            )
            f.write(line + "\n")


def group_by_track(data: np.ndarray) -> Dict[int, np.ndarray]:
    """Group detections by track ID."""
    tracks = defaultdict(list)
    for row in data:
        tid = int(row[1])
        tracks[tid].append(row)
    return {tid: np.array(rows) for tid, rows in tracks.items()}


def interpolate_gaps(data: np.ndarray, max_gap: int = 15) -> np.ndarray:
    """
    Fill short gaps in tracks with linear interpolation.
    
    Args:
        data: MOT format array (N, 10)
        max_gap: Maximum gap length to interpolate (frames)
    
    Returns:
        Augmented MOT array with interpolated detections
    """
    if len(data) == 0:
        return data
    
    tracks = group_by_track(data)
    all_rows = []
    
    for tid, track_data in tracks.items():
        # Sort by frame
        track_data = track_data[np.argsort(track_data[:, 0])]
        frames = track_data[:, 0].astype(int)
        
        new_rows = []
        for i in range(len(track_data)):
            new_rows.append(track_data[i])
            
            if i < len(track_data) - 1:
                curr_frame = int(frames[i])
                next_frame = int(frames[i + 1])
                gap = next_frame - curr_frame - 1
                
                if 0 < gap <= max_gap:
                    # Linear interpolation
                    for g in range(1, gap + 1):
                        alpha = g / (gap + 1)
                        interp_row = track_data[i].copy()
                        interp_row[0] = curr_frame + g  # frame
                        # Interpolate x, y, w, h
                        interp_row[2:6] = (1 - alpha) * track_data[i, 2:6] + alpha * track_data[i + 1, 2:6]
                        # Keep conf as average
                        interp_row[6] = (track_data[i, 6] + track_data[i + 1, 6]) / 2
                        new_rows.append(interp_row)
        
        all_rows.extend(new_rows)
    
    if not all_rows:
        return data
    
    result = np.array(all_rows, dtype=np.float32)
    # Sort by frame, then by track ID
    result = result[np.lexsort((result[:, 1], result[:, 0]))]
    return result


def compute_iou(box1: np.ndarray, box2: np.ndarray) -> float:
    """Compute IoU between two boxes (x, y, w, h format)."""
    x1, y1, w1, h1 = box1
    x2, y2, w2, h2 = box2
    
    # Convert to x1y1x2y2
    ax1, ay1, ax2, ay2 = x1, y1, x1 + w1, y1 + h1
    bx1, by1, bx2, by2 = x2, y2, x2 + w2, y2 + h2
    
    # Intersection
    ix1 = max(ax1, bx1)
    iy1 = max(ay1, by1)
    ix2 = min(ax2, bx2)
    iy2 = min(ay2, by2)
    
    if ix2 <= ix1 or iy2 <= iy1:
        return 0.0
    
    inter = (ix2 - ix1) * (iy2 - iy1)
    area1 = w1 * h1
    area2 = w2 * h2
    union = area1 + area2 - inter
    
    return inter / (union + 1e-8)


def predict_position(track_data: np.ndarray, target_frame: int) -> Optional[np.ndarray]:
    """
    Predict box position at target_frame using linear velocity model.
    Uses last N frames to estimate velocity.
    """
    if len(track_data) < 2:
        return track_data[-1, 2:6] if len(track_data) > 0 else None
    
    # Use last 5 frames for velocity estimation
    recent = track_data[-min(5, len(track_data)):]
    recent = recent[np.argsort(recent[:, 0])]
    
    if len(recent) < 2:
        return recent[-1, 2:6]
    
    # Linear regression for velocity
    frames = recent[:, 0]
    boxes = recent[:, 2:6]
    
    dt = frames[-1] - frames[0]
    if dt == 0:
        return boxes[-1]
    
    velocity = (boxes[-1] - boxes[0]) / dt
    last_frame = frames[-1]
    last_box = boxes[-1]
    
    # Predict
    pred_box = last_box + velocity * (target_frame - last_frame)
    return pred_box


def merge_tracklets(data: np.ndarray, 
                    max_time_gap: int = 20,
                    min_iou: float = 0.45,
                    max_velocity_diff: float = 30.0) -> np.ndarray:
    """
    Merge tracklet fragments that likely belong to the same identity.
    
    Conservative merging rules:
    1. Time gap between end of track A and start of track B < max_time_gap
    2. Predicted position of A at B's start has IoU > min_iou with B's first box
    3. Velocity patterns are similar
    4. Both tracklets must be at least min_length frames (avoids merging noise)
    
    Args:
        data: MOT format array
        max_time_gap: Max frames between tracklets to consider merging (default 20 ≈ 0.8s)
        min_iou: Minimum IoU for predicted position match (default 0.45 — tighter than before)
        max_velocity_diff: Maximum velocity difference in pixels/frame (default 30)
    
    Returns:
        MOT array with merged track IDs
    """
    if len(data) == 0:
        return data
    
    tracks = group_by_track(data)
    
    # Compute track statistics
    track_stats = {}
    for tid, track_data in tracks.items():
        track_data = track_data[np.argsort(track_data[:, 0])]
        frames = track_data[:, 0].astype(int)
        
        # Velocity estimation
        if len(track_data) >= 2:
            dt = frames[-1] - frames[0]
            if dt > 0:
                vel = (track_data[-1, 2:4] - track_data[0, 2:4]) / dt
            else:
                vel = np.array([0.0, 0.0])
        else:
            vel = np.array([0.0, 0.0])
        
        track_stats[tid] = {
            'start_frame': int(frames.min()),
            'end_frame': int(frames.max()),
            'first_box': track_data[0, 2:6],
            'last_box': track_data[-1, 2:6],
            'velocity': vel,
            'data': track_data,
            'length': len(track_data)
        }
    
    # Find merge candidates
    merge_map = {}  # tid -> new_tid
    used = set()
    
    # Sort tracks by start frame
    sorted_tids = sorted(track_stats.keys(), key=lambda t: track_stats[t]['start_frame'])
    
    for tid_a in sorted_tids:
        if tid_a in used:
            continue
        
        stats_a = track_stats[tid_a]
        end_a = stats_a['end_frame']

        # Skip very short tracklets as merge source (likely noise)
        if stats_a['length'] < 5:
            continue
        
        best_match = None
        best_score = 0
        
        for tid_b in sorted_tids:
            if tid_b == tid_a or tid_b in used:
                continue
            
            stats_b = track_stats[tid_b]
            start_b = stats_b['start_frame']

            # Skip very short tracklets as merge target too
            if stats_b['length'] < 5:
                continue
            
            # Check time gap
            time_gap = start_b - end_a
            if time_gap <= 0 or time_gap > max_time_gap:
                continue
            
            # Predict A's position at B's start
            pred_box = predict_position(stats_a['data'], start_b)
            if pred_box is None:
                continue
            
            # Check IoU
            iou = compute_iou(pred_box, stats_b['first_box'])
            if iou < min_iou:
                continue
            
            # Check velocity similarity
            vel_diff = np.linalg.norm(stats_a['velocity'] - stats_b['velocity'])
            if vel_diff > max_velocity_diff:
                continue

            # Check size consistency: bbox dimensions shouldn't differ wildly
            last_wh = stats_a['last_box'][2:4]   # w, h of track A's last box
            first_wh = stats_b['first_box'][2:4]  # w, h of track B's first box
            if last_wh[0] > 0 and last_wh[1] > 0:
                w_ratio = max(first_wh[0], last_wh[0]) / (min(first_wh[0], last_wh[0]) + 1e-6)
                h_ratio = max(first_wh[1], last_wh[1]) / (min(first_wh[1], last_wh[1]) + 1e-6)
                if w_ratio > 1.8 or h_ratio > 1.8:
                    continue  # size changed too much — probably different person
            
            # Score: prefer closer time gaps and higher IoU
            score = iou * (1.0 / (time_gap + 1))
            
            if score > best_score:
                best_score = score
                best_match = tid_b
        
        if best_match is not None:
            # Merge tid_b into tid_a
            merge_map[best_match] = tid_a
            used.add(best_match)
    
    # Apply merge map (resolve chains)
    def resolve(tid):
        visited = set()
        while tid in merge_map and tid not in visited:
            visited.add(tid)
            tid = merge_map[tid]
        return tid
    
    final_merge = {tid: resolve(tid) for tid in merge_map}
    
    # Apply to data
    result = data.copy()
    for i, row in enumerate(result):
        tid = int(row[1])
        if tid in final_merge:
            result[i, 1] = final_merge[tid]
    
    # Re-sort
    result = result[np.lexsort((result[:, 1], result[:, 0]))]
    
    merged_count = len(final_merge)
    if merged_count > 0:
        print(f"  [merge] merged {merged_count} tracklet pairs")
    
    return result


def postprocess_tracks(data: np.ndarray,
                       interpolate: bool = True,
                       merge: bool = True,
                       max_interp_gap: int = 10,
                       max_merge_gap: int = 20,
                       min_merge_iou: float = 0.45) -> np.ndarray:
    """
    Full post-processing pipeline.
    
    Args:
        data: MOT format array
        interpolate: Whether to interpolate gaps
        merge: Whether to merge tracklets
        max_interp_gap: Max gap for interpolation
        max_merge_gap: Max gap for merging
        min_merge_iou: Min IoU for merging
    
    Returns:
        Processed MOT array
    """
    if len(data) == 0:
        return data
    
    original_count = len(data)
    original_ids = len(np.unique(data[:, 1]))
    
    result = data.copy()
    
    # Step 1: Merge tracklets first (before interpolation)
    if merge:
        result = merge_tracklets(result, 
                                 max_time_gap=max_merge_gap,
                                 min_iou=min_merge_iou)
    
    # Step 2: Interpolate gaps
    if interpolate:
        result = interpolate_gaps(result, max_gap=max_interp_gap)
    
    final_count = len(result)
    final_ids = len(np.unique(result[:, 1]))
    
    print(f"  [postprocess] {original_count} -> {final_count} detections, "
          f"{original_ids} -> {final_ids} IDs")
    
    return result


def process_file(input_path: str, output_path: str, **kwargs) -> dict:
    """Process a single MOT file."""
    data = load_mot_file(input_path)
    
    if len(data) == 0:
        save_mot_file(output_path, data)
        return {'input_dets': 0, 'output_dets': 0, 'input_ids': 0, 'output_ids': 0}
    
    original_ids = len(np.unique(data[:, 1]))
    result = postprocess_tracks(data, **kwargs)
    final_ids = len(np.unique(result[:, 1]))
    
    save_mot_file(output_path, result)
    
    return {
        'input_dets': len(data),
        'output_dets': len(result),
        'input_ids': original_ids,
        'output_ids': final_ids
    }


if __name__ == "__main__":
    # Test with a single file
    import argparse
    
    parser = argparse.ArgumentParser(description="Post-process MOT tracking output")
    parser.add_argument("input", help="Input MOT file")
    parser.add_argument("output", help="Output MOT file")
    parser.add_argument("--max-interp-gap", type=int, default=10)
    parser.add_argument("--max-merge-gap", type=int, default=20)
    parser.add_argument("--min-merge-iou", type=float, default=0.45)
    parser.add_argument("--no-interpolate", action="store_true")
    parser.add_argument("--no-merge", action="store_true")
    
    args = parser.parse_args()
    
    stats = process_file(
        args.input, 
        args.output,
        interpolate=not args.no_interpolate,
        merge=not args.no_merge,
        max_interp_gap=args.max_interp_gap,
        max_merge_gap=args.max_merge_gap,
        min_merge_iou=args.min_merge_iou
    )
    
    print(f"Processed: {args.input} -> {args.output}")
    print(f"  Detections: {stats['input_dets']} -> {stats['output_dets']}")
    print(f"  IDs: {stats['input_ids']} -> {stats['output_ids']}")
