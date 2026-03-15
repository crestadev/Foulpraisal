#!/usr/bin/env python
"""
track_video.py — Bridge script between Django backend and AI pipeline.
======================================================================
Called as a subprocess by the backend's ai_integration service.

Contract:
  - Accepts --input (video path), --output-dir (where to write results), --model (YOLO weights)
  - Writes  <output-dir>/summary.json         (analysis results)
  - Writes  <output-dir>/output_video.avi      (annotated video, XVID codec)
  - Prints  PROGRESS:<pct>:<step>:<elapsed>:<message>  lines to stdout
  - Exits 0 on success, non-zero on failure
  - All errors go to stderr
"""
import argparse
import json
import sys
import time
import traceback
import numpy as np
from pathlib import Path


# ─── Path setup ────────────────────────────────────────────────────────────
# This script lives in ai/scripts/.  The pipeline modules live in ai/YOLO26/.
SCRIPT_DIR = Path(__file__).resolve().parent          # ai/scripts/
AI_ROOT = SCRIPT_DIR.parent                           # ai/
YOLO_DIR = AI_ROOT / "YOLO26"                         # ai/YOLO26/

# Add YOLO26 to sys.path so its packages (utils, trackers, …) are importable
if str(YOLO_DIR) not in sys.path:
    sys.path.insert(0, str(YOLO_DIR))
# Add AI_ROOT so Jersey/ is importable
if str(AI_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_ROOT))


# ─── Progress helper ──────────────────────────────────────────────────────
_start_time = None


def progress(pct: int, step: str, message: str = ""):
    """Print a structured PROGRESS line the backend can parse."""
    elapsed = time.time() - _start_time if _start_time else 0
    msg = message or step
    # Format: PROGRESS:<pct>:<step>:<elapsed_sec>:<human message>
    print(f"PROGRESS:{pct}:{step}:{elapsed:.1f}:{msg}", flush=True)


def _calibration_from_backend(data: dict) -> dict | None:
    """
    Convert backend PitchCalibration JSON into the format expected by
    ViewTransformer: {pixel_vertices, court_width, court_length}.

    Uses cv2.findHomography when >4 points are given, and picks the
    4 best-fit source vertices for the perspective transform region.
    For exactly 4 points, maps directly to pixel_vertices.
    """
    import cv2
    img_pts = data.get("image_points", [])
    pitch_pts = data.get("pitch_points", [])
    if len(img_pts) < 4 or len(pitch_pts) < 4:
        return None

    court_width = data.get("court_width", 68.0)
    court_length = data.get("court_length", 23.32)

    src = np.array(img_pts, dtype=np.float32)
    dst = np.array(pitch_pts, dtype=np.float32)

    if len(src) == 4:
        # Exactly 4 points → direct mapping
        return {
            "pixel_vertices": src.tolist(),
            "court_width": court_width,
            "court_length": court_length,
        }

    # More than 4 points → compute homography, then choose 4 corner-like
    # source points that span the visible region
    H, mask = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)
    if H is None:
        return None

    # Use the bounding rectangle of all destination points as the target quad
    x_min, y_min = dst.min(axis=0)
    x_max, y_max = dst.max(axis=0)

    target_corners = np.array([
        [x_min, y_min],
        [x_max, y_min],
        [x_max, y_max],
        [x_min, y_max],
    ], dtype=np.float32)

    # Back-project the pitch corners into pixel space
    try:
        H_inv = np.linalg.inv(H)
    except np.linalg.LinAlgError:
        print("[WARN] Singular homography matrix – calibration unusable", file=sys.stderr)
        return None
    ones = np.ones((4, 1), dtype=np.float32)
    target_h = np.hstack([target_corners, ones])
    pixel_h = (H_inv @ target_h.T).T
    pixel_corners = (pixel_h[:, :2] / pixel_h[:, 2:3]).tolist()

    return {
        "pixel_vertices": pixel_corners,
        "court_width": court_width,
        "court_length": court_length,
    }


# ─── Main pipeline ────────────────────────────────────────────────────────
def run(input_video: str, output_dir: str, model_path: str,
        calibration_override: dict = None):
    global _start_time
    _start_time = time.time()

    input_path = Path(input_video)
    out_dir = Path(output_dir)
    model = Path(model_path)

    # Validate inputs
    if not input_path.exists():
        raise FileNotFoundError(f"Input video not found: {input_path}")
    if not model.exists():
        raise FileNotFoundError(f"Model weights not found: {model}")
    out_dir.mkdir(parents=True, exist_ok=True)

    # ── Step 1: Read video ─────────────────────────────────────────────
    progress(5, "read_video", "Reading video frames")
    from utils import read_video, save_video
    video_frames, fps = read_video(str(input_path))
    if not video_frames:
        raise RuntimeError(f"No frames read from {input_path}")
    frame_count_raw = len(video_frames)
    print(f"[INFO] Read {frame_count_raw} frames at {fps:.2f} FPS", file=sys.stderr)

    # Resolve calibration — prefer backend-provided override
    if calibration_override is not None:
        calibration = _calibration_from_backend(calibration_override)
        has_calibration = calibration is not None
        print(f"[INFO] Using backend-provided calibration ({len(calibration_override.get('image_points', []))} points)", file=sys.stderr)
    else:
        sys.path.insert(0, str(YOLO_DIR))
        from calibrations import load_calibration, resolve_calibration_key
        cal_key = resolve_calibration_key(str(input_path))
        calibration = load_calibration(cal_key)
        has_calibration = calibration is not None
        if not has_calibration:
            print(f"[INFO] No calibration for '{cal_key}' — speed/distance skipped.", file=sys.stderr)

    # ── Step 2: Detection + tracking ───────────────────────────────────
    progress(10, "tracking", "Running YOLO detection + ByteTrack tracking")
    from trackers import Tracker
    tracker = Tracker(str(model))
    tracks = tracker.get_object_tracks(video_frames, read_from_stub=False)
    tracker.add_position_to_tracks(tracks)

    # ── Step 3: Camera movement ────────────────────────────────────────
    progress(30, "camera", "Estimating camera movement")
    from camera_movement_estimator import CameraMovementEstimator
    camera_estimator = CameraMovementEstimator(video_frames[0])
    camera_movement = camera_estimator.get_camera_movement(video_frames, read_from_stub=False)

    # ── Step 4: Align lengths ──────────────────────────────────────────
    progress(35, "align", "Aligning frame data")
    frame_count = min(
        len(video_frames),
        len(camera_movement),
        len(tracks["players"]),
        len(tracks["referees"]),
        len(tracks["ball"]),
    )
    video_frames = video_frames[:frame_count]
    camera_movement = camera_movement[:frame_count]
    for key in ("players", "referees", "ball"):
        tracks[key] = tracks[key][:frame_count]

    # ── Step 5: Camera compensation ────────────────────────────────────
    progress(40, "compensate", "Applying camera compensation")
    camera_estimator.add_adjust_positions_to_tracks(tracks, camera_movement)

    # ── Step 6: View transform ─────────────────────────────────────────
    progress(45, "transform", "Mapping to pitch coordinates")
    from view_transformer import ViewTransformer
    if has_calibration:
        view_transformer = ViewTransformer(
            pixel_vertices=calibration["pixel_vertices"],
            court_width=calibration.get("court_width"),
            court_length=calibration.get("court_length"),
        )
    else:
        view_transformer = ViewTransformer(pixel_vertices=None)
    view_transformer.add_transformed_position_to_tracks(tracks)

    # ── Step 7: Ball interpolation ─────────────────────────────────────
    progress(50, "ball_interp", "Interpolating ball positions")
    tracks["ball"] = tracker.interpolate_ball_positions(tracks["ball"])

    # ── Step 8: Speed & distance ───────────────────────────────────────
    progress(55, "speed", "Calculating speed and distance")
    from speed_and_distance_estimator import SpeedAndDistance_Estimator
    speed_estimator = SpeedAndDistance_Estimator(frame_rate=fps)
    if has_calibration:
        speed_estimator.add_speed_and_distance_to_tracks(tracks)
    else:
        print("[INFO] Skipping speed/distance — no calibration.", file=sys.stderr)

    # ── Step 9: Team assignment ────────────────────────────────────────
    progress(60, "teams", "Assigning teams by jersey colour")
    from team_assigner import TeamAssigner
    team_assigner = TeamAssigner()

    n_samples = 8
    sample_indices = sorted(set(
        int(i * frame_count / n_samples) for i in range(n_samples)
    ))
    sample_indices = [i for i in sample_indices if 0 <= i < frame_count]
    extra_frames = [video_frames[i] for i in sample_indices[1:]]
    extra_tracks = [tracks["players"][i] for i in sample_indices[1:]]
    team_assigner.assign_team_color(
        video_frames[0], tracks["players"][0],
        extra_frames=extra_frames,
        extra_tracks=extra_tracks,
    )

    for fnum, player_track in enumerate(tracks["players"]):
        for pid, trk in player_track.items():
            bbox = trk.get("bbox")
            if bbox is None:
                continue
            team = team_assigner.get_player_team(video_frames[fnum], bbox, pid)
            tracks["players"][fnum][pid]["team"] = team
            tracks["players"][fnum][pid]["team_color"] = team_assigner.team_colors[team]

    # ── Step 10: Ball control (3-state: team1 / team2 / unknown) ──────
    progress(70, "ball_control", "Calculating ball control")
    from player_ball_assigner import PlayerBallAssigner
    ball_assigner = PlayerBallAssigner()
    team_ball_control = []
    _poss_player = -1
    _poss_hold = 0
    HOLD_THRESHOLD = 3
    # 0 = unknown/contested, 1 = team 1, 2 = team 2

    for fnum, player_track in enumerate(tracks["players"]):
        ball_dict = tracks["ball"][fnum]
        ball_track = next(iter(ball_dict.values()), None) if ball_dict else None

        if ball_track is None:
            # Ball not detected → unknown
            team_ball_control.append(0)
            _poss_hold = 0
            _poss_player = -1
            continue

        ball_bbox = ball_track.get("bbox")
        if ball_bbox is None:
            team_ball_control.append(0)
            _poss_hold = 0
            _poss_player = -1
            continue

        assigned = ball_assigner.assign_ball_to_player(player_track, ball_bbox)
        if assigned != -1:
            if assigned == _poss_player:
                _poss_hold += 1
            else:
                _poss_hold = 1
                _poss_player = assigned
            if _poss_hold >= HOLD_THRESHOLD:
                tracks["players"][fnum][assigned]["has_ball"] = True
                team_ball_control.append(tracks["players"][fnum][assigned]["team"])
            else:
                # Hold not yet reached → unknown/contested
                team_ball_control.append(0)
        else:
            # No player close enough → loose ball / unknown
            _poss_hold = 0
            _poss_player = -1
            team_ball_control.append(0)

    team_ball_control_arr = np.array(team_ball_control)

    # ── Step 11: Draw annotated video ──────────────────────────────────
    progress(80, "draw", "Drawing annotations on video")
    output_frames = tracker.draw_annotations(video_frames, tracks, team_ball_control_arr)
    output_frames = camera_estimator.draw_camera_movement(output_frames, camera_movement)
    if has_calibration:
        speed_estimator.draw_speed_and_distance(output_frames, tracks)

    # ── Step 11b: Frame validation ──────────────────────────────────────
    if output_frames:
        ref = output_frames[0]
        bad = 0
        for i, f in enumerate(output_frames):
            if f is None:
                print(f"[BAD] Frame {i} is None", file=sys.stderr); bad += 1
            elif f.shape[:2] != ref.shape[:2]:
                print(f"[BAD] Frame {i} size mismatch: {f.shape[:2]} vs {ref.shape[:2]}", file=sys.stderr); bad += 1
            elif f.dtype != ref.dtype:
                print(f"[BAD] Frame {i} dtype mismatch: {f.dtype} vs {ref.dtype}", file=sys.stderr); bad += 1
        print(f"[DEBUG] output_frames={len(output_frames)}, "
              f"first_frame_shape={ref.shape}, dtype={ref.dtype}, "
              f"total_bad_frames={bad}", file=sys.stderr)

    # ── Step 12: Save output video ─────────────────────────────────────
    progress(90, "save_video", "Saving annotated video")
    output_video_path = out_dir / "output_video.avi"
    save_video(output_frames, str(output_video_path), fps=fps)
    print(f"[INFO] Saved annotated video: {output_video_path}", file=sys.stderr)

    # ── Step 13: Build & save summary JSON ─────────────────────────────
    progress(95, "summary", "Generating analysis summary")
    summary = _build_summary(tracks, team_ball_control_arr, frame_count,
                              has_movement_data=has_calibration,
                              view_transformer=view_transformer,
                              fps=fps)
    summary_path = out_dir / "summary.json"
    with open(summary_path, "w") as f:
        json.dump(summary, f, indent=2, default=_json_default)
    print(f"[INFO] Saved summary: {summary_path}", file=sys.stderr)

    progress(100, "done", "Analysis complete")


def _json_default(obj):
    """Handle numpy types for JSON serialisation."""
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        return float(obj)
    if isinstance(obj, np.ndarray):
        return obj.tolist()
    return str(obj)


def _build_summary(tracks, team_ball_control, frame_count, has_movement_data=False,
                   view_transformer=None, fps=25.0):
    """
    Build a JSON-serialisable summary dict from the processed tracks.
    """
    from speed_and_distance_estimator.speed_and_distance_estimator import MOVEMENT_CONFIG

    frame_window = MOVEMENT_CONFIG.get("frame_window", 12)

    # ── Ball control (3-state) ─────────────────────────────────────────
    total = len(team_ball_control) if len(team_ball_control) > 0 else 1
    team1_frames = int(np.sum(team_ball_control == 1))
    team2_frames = int(np.sum(team_ball_control == 2))
    unknown_frames = int(np.sum(team_ball_control == 0))
    ball_control = {
        "team_1": round(team1_frames / total * 100, 1),
        "team_2": round(team2_frames / total * 100, 1),
        "unknown": round(unknown_frames / total * 100, 1),
    }

    # ── Per-player aggregated stats ────────────────────────────────────
    # Collect per-window speed samples (one per measurement window, not per frame)
    # and extract final cumulative distance (taking the MAX value, not summing).
    player_data = {}  # pid → {team, window_speeds[], final_distance}

    for fnum in range(frame_count):
        for pid, trk in tracks["players"][fnum].items():
            if pid not in player_data:
                player_data[pid] = {
                    "team": trk.get("team", 0),
                    "window_speeds": [],
                    "final_distance": 0.0,
                    "_seen_deltas": set(),   # de-dup speed samples by delta identity
                }

            # Track the final (largest) cumulative distance for this player.
            # The 'distance' field is already cumulative, so the maximum
            # value across all frames is the correct total distance.
            dist = trk.get("distance")
            if dist is not None and dist > player_data[pid]["final_distance"]:
                player_data[pid]["final_distance"] = dist

            # Collect speed samples — one per measurement window.
            # The estimator writes the same speed+delta to every frame in a window.
            # We de-dup by using (fnum // frame_window) as a window ID; only the
            # first frame encountered for each window contributes a speed sample.
            spd = trk.get("speed")
            delta = trk.get("distance_delta")
            if spd is not None and delta is not None:
                window_id = fnum // frame_window if frame_window > 0 else fnum
                if window_id not in player_data[pid]["_seen_deltas"]:
                    player_data[pid]["_seen_deltas"].add(window_id)
                    player_data[pid]["window_speeds"].append(spd)

    # ── Sprint event detection ─────────────────────────────────────────
    sprint_start_kmh = MOVEMENT_CONFIG["sprint_start_kmh"]
    sprint_end_kmh = MOVEMENT_CONFIG["sprint_end_kmh"]
    min_sprint_frames = MOVEMENT_CONFIG["min_sprint_frames"]

    def _count_sprint_events(pid):
        """
        Count sprint events using hysteresis-based state machine.
        A sprint starts when speed exceeds sprint_start_kmh,
        ends when speed drops below sprint_end_kmh,
        and only counts if the sprint lasted at least min_sprint_frames.
        """
        in_sprint = False
        sprint_frame_count = 0
        sprint_events = 0

        for fnum in range(frame_count):
            trk = tracks["players"][fnum].get(pid)
            spd = trk.get("speed") if trk else None

            if spd is not None and spd >= sprint_start_kmh:
                if not in_sprint:
                    in_sprint = True
                    sprint_frame_count = 1
                else:
                    sprint_frame_count += 1
            elif in_sprint:
                if spd is not None and spd >= sprint_end_kmh:
                    # Still above hysteresis threshold, keep sprint going
                    sprint_frame_count += 1
                else:
                    # Sprint ended
                    if sprint_frame_count >= min_sprint_frames:
                        sprint_events += 1
                    in_sprint = False
                    sprint_frame_count = 0

        # Handle sprint still in progress at end of clip
        if in_sprint and sprint_frame_count >= min_sprint_frames:
            sprint_events += 1

        return sprint_events

    # ── Build final player dict ────────────────────────────────────────
    clip_duration_sec = frame_count / fps if fps > 0 else 0

    players = {}
    for pid, d in player_data.items():
        speeds = d["window_speeds"]
        final_dist = d["final_distance"]
        avg_speed = float(np.mean(speeds)) if speeds else 0.0
        max_speed = float(np.max(speeds)) if speeds else 0.0
        sprint_count = _count_sprint_events(pid) if has_movement_data else 0

        # ── Sanity warnings (debug / developer-facing) ─────────────
        if clip_duration_sec > 0 and final_dist > 0:
            implied_avg_speed_ms = final_dist / clip_duration_sec
            implied_avg_speed_kmh = implied_avg_speed_ms * 3.6
            if final_dist > clip_duration_sec * 12.0:
                # 12 m/s ≈ 43 km/h — absolute max for any human.  Anything
                # higher means the distance is still wrong.
                print(f"[SANITY] Player {pid}: distance {final_dist:.1f} m in "
                      f"{clip_duration_sec:.1f} s implies {implied_avg_speed_kmh:.1f} km/h "
                      f"avg — unusually high", file=sys.stderr)
            if sprint_count > clip_duration_sec / 3:
                # More than 1 sprint per 3 seconds is suspicious
                print(f"[SANITY] Player {pid}: {sprint_count} sprints in "
                      f"{clip_duration_sec:.1f} s — unusually high", file=sys.stderr)

        players[str(pid)] = {
            "team": int(d["team"]),
            "total_distance": round(final_dist, 1),
            "avg_speed": round(avg_speed, 1),
            "max_speed": round(max_speed, 1),
            "sprints": sprint_count,
        }

    # ── Debug summary ──────────────────────────────────────────────────
    if has_movement_data and players:
        total_players = len(players)
        distances = [p["total_distance"] for p in players.values()]
        sprints = [p["sprints"] for p in players.values()]
        print(f"[MovementSummary] clip={clip_duration_sec:.1f}s  fps={fps:.1f}  "
              f"players={total_players}  "
              f"dist_range=[{min(distances):.1f}, {max(distances):.1f}] m  "
              f"sprint_range=[{min(sprints)}, {max(sprints)}]",
              file=sys.stderr)

    _has_projection = has_movement_data and view_transformer and view_transformer.enabled

    return {
        "frame_count": frame_count,
        "ball_control": ball_control,
        "has_movement_data": has_movement_data,
        "players": players,
        "pitch_positions": _collect_pitch_positions(tracks, frame_count, view_transformer) if _has_projection else None,
        "trajectories": _collect_trajectories(tracks, frame_count, view_transformer, fps) if _has_projection else None,
        "team_heatmaps": _collect_team_heatmaps(tracks, frame_count, view_transformer) if _has_projection else None,
    }


def _collect_trajectories(tracks, frame_count, view_transformer, fps):
    """
    Collect per-player trajectory trails from projected pitch coordinates.

    Samples every SAMPLE_INTERVAL frames (default ~0.2 s) to keep JSON
    compact while providing enough density for smooth trails.

    Returns:
        {
            "sample_interval": int,
            "players": {
                "<pid>": { "team": int, "points": [ {frame, x, y} ] }
            }
        }
    """
    SAMPLE_INTERVAL = max(1, round(fps * 0.2))  # ~5 samples/sec
    court_w = view_transformer.court_width if hasattr(view_transformer, 'court_width') else 68.0
    court_l = view_transformer.court_length if hasattr(view_transformer, 'court_length') else 105.0
    TOL = 2.0

    player_trails = {}  # pid → {"team": int, "points": []}

    for fnum in range(0, frame_count, SAMPLE_INTERVAL):
        player_frame = tracks["players"][fnum]
        for pid, trk in player_frame.items():
            foot = trk.get("position_adjusted")
            if foot is None:
                continue
            pos, reason = view_transformer.transform_point_validated(foot)
            if pos is None:
                continue
            x, y = pos
            if not (np.isfinite(x) and np.isfinite(y)):
                continue
            if x < -TOL or x > court_l + TOL or y < -TOL or y > court_w + TOL:
                continue

            pid_str = str(int(pid))
            if pid_str not in player_trails:
                player_trails[pid_str] = {
                    "team": int(trk.get("team", 0)),
                    "points": [],
                }
            player_trails[pid_str]["points"].append({
                "frame": fnum,
                "x": round(float(x), 2),
                "y": round(float(y), 2),
            })

    return {
        "sample_interval": SAMPLE_INTERVAL,
        "players": player_trails,
    }


def _collect_team_heatmaps(tracks, frame_count, view_transformer):
    """
    Build 2D density grids (one per team) from all valid projected positions.

    The pitch is divided into cells of CELL_SIZE metres.  Each valid
    player-frame position increments the corresponding cell count.
    The grid is returned as a flat list of rows (row-major, top-to-bottom),
    normalised to [0, 1] by dividing by the maximum cell value.

    Returns:
        {
            "cell_size": float,
            "grid_rows": int,   # number of rows (Y axis / width)
            "grid_cols": int,   # number of cols (X axis / length)
            "team_1": [[float, ...], ...],   # normalised 2D array
            "team_2": [[float, ...], ...],
        }
    """
    CELL_SIZE = 2.0  # metres
    court_w = view_transformer.court_width if hasattr(view_transformer, 'court_width') else 68.0
    court_l = view_transformer.court_length if hasattr(view_transformer, 'court_length') else 105.0

    import math
    grid_cols = math.ceil(court_l / CELL_SIZE)
    grid_rows = math.ceil(court_w / CELL_SIZE)

    grid_1 = np.zeros((grid_rows, grid_cols), dtype=np.float64)
    grid_2 = np.zeros((grid_rows, grid_cols), dtype=np.float64)

    # Sample every few frames to keep computation manageable
    SAMPLE_STEP = max(1, frame_count // 500)

    for fnum in range(0, frame_count, SAMPLE_STEP):
        player_frame = tracks["players"][fnum]
        for pid, trk in player_frame.items():
            team = trk.get("team", 0)
            if team not in (1, 2):
                continue

            foot = trk.get("position_adjusted")
            if foot is None:
                continue
            pos, reason = view_transformer.transform_point_validated(foot)
            if pos is None:
                continue
            x, y = pos
            if not (np.isfinite(x) and np.isfinite(y)):
                continue
            if x < 0 or x > court_l or y < 0 or y > court_w:
                continue

            col = min(int(x / CELL_SIZE), grid_cols - 1)
            row = min(int(y / CELL_SIZE), grid_rows - 1)

            if team == 1:
                grid_1[row, col] += 1.0
            else:
                grid_2[row, col] += 1.0

    # Normalise to [0, 1]
    max_1 = grid_1.max()
    max_2 = grid_2.max()
    if max_1 > 0:
        grid_1 /= max_1
    if max_2 > 0:
        grid_2 /= max_2

    return {
        "cell_size": CELL_SIZE,
        "grid_rows": grid_rows,
        "grid_cols": grid_cols,
        "team_1": [[round(float(v), 3) for v in row] for row in grid_1],
        "team_2": [[round(float(v), 3) for v in row] for row in grid_2],
    }


def _collect_pitch_positions(tracks, frame_count, view_transformer):
    """
    Collect sampled snapshots of projected player positions for the
    top-down pitch preview, with per-frame projection diagnostics.

    Each snapshot:
        {
            "frame": int,
            "players": [ {id, team, x, y} ],
            "diag": {
                "total_tracked": int,
                "with_bbox": int,
                "with_foot_point": int,
                "attempted": int,
                "projected_ok": int,
                "rejected_outside_quad": int,
                "rejected_out_of_bounds": int,
                "rejected_non_finite": int,
                "rejected_no_foot_point": int,
            }
        }

    Samples up to ~10 evenly-spaced frames to keep the JSON small.
    """
    MAX_SNAPSHOTS = 10
    step = max(1, frame_count // MAX_SNAPSHOTS)
    indices = list(range(0, frame_count, step))
    if (frame_count - 1) not in indices:
        indices.append(frame_count - 1)

    snapshots = []
    for fnum in indices:
        player_frame = tracks["players"][fnum]

        diag = {
            "total_tracked": 0,
            "with_bbox": 0,
            "with_foot_point": 0,
            "attempted": 0,
            "projected_ok": 0,
            "rejected_outside_quad": 0,
            "rejected_out_of_bounds": 0,
            "rejected_non_finite": 0,
            "rejected_no_foot_point": 0,
        }

        entries = []
        for pid, trk in player_frame.items():
            diag["total_tracked"] += 1

            bbox = trk.get("bbox")
            if bbox is None:
                continue
            diag["with_bbox"] += 1

            foot = trk.get("position_adjusted")
            if foot is None:
                diag["rejected_no_foot_point"] += 1
                continue
            diag["with_foot_point"] += 1
            diag["attempted"] += 1

            pos, reason = view_transformer.transform_point_validated(foot)
            if pos is None:
                key = f"rejected_{reason}" if f"rejected_{reason}" in diag else None
                if key:
                    diag[key] += 1
                elif reason == "outside_source_quad":
                    diag["rejected_outside_quad"] += 1
                elif reason in ("out_of_bounds_x", "out_of_bounds_y"):
                    diag["rejected_out_of_bounds"] += 1
                elif reason == "non_finite":
                    diag["rejected_non_finite"] += 1
                continue

            diag["projected_ok"] += 1
            entries.append({
                "id": int(pid),
                "team": int(trk.get("team", 0)),
                "x": pos[0],
                "y": pos[1],
            })

        snapshots.append({
            "frame": fnum,
            "players": entries,
            "diag": diag,
        })
    return snapshots


# ─── Entry point ──────────────────────────────────────────────────────────
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run AI analysis on a match video")
    parser.add_argument("--input", required=True, help="Path to input video file")
    parser.add_argument("--output-dir", required=True, help="Directory to write results into")
    parser.add_argument("--model", required=True, help="Path to YOLO model weights")
    parser.add_argument("--calibration-json", default=None,
                        help="JSON string with calibration data from the backend")
    args = parser.parse_args()

    calibration_override = None
    if args.calibration_json:
        calibration_override = json.loads(args.calibration_json)

    try:
        run(args.input, args.output_dir, args.model,
            calibration_override=calibration_override)
    except Exception:
        traceback.print_exc()
        sys.exit(1)
