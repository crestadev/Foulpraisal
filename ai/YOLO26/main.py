"""
YOLO26 Football Analysis Pipeline
==================================
Accepts any football video, runs detection + tracking + team assignment,
and produces an annotated output video.

Speed/distance analytics are gated behind valid pitch calibration.
Stubs are validated before use.  The pipeline never crashes on
mismatched lengths or missing analytics.
"""

from utils import read_video, save_video
from trackers import Tracker
import sys
import numpy as np
from pathlib import Path
from team_assigner import TeamAssigner
from player_ball_assigner import PlayerBallAssigner
from camera_movement_estimator import CameraMovementEstimator
from view_transformer import ViewTransformer
from speed_and_distance_estimator import SpeedAndDistance_Estimator
from config import PipelineConfig, parse_args
from calibrations import load_calibration, has_valid_calibration, resolve_calibration_key

# Jersey recogniser lives one level up
AI_ROOT = Path(__file__).resolve().parent.parent
if str(AI_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_ROOT))
from Jersey.jersey_recogniser import JerseyRecogniser


# ── Helpers ────────────────────────────────────────────────────────────────

def validate_pipeline_lengths(video_frames, tracks, camera_movement_per_frame,
                              team_ball_control=None, *, debug=False):
    """Check all per-frame arrays are the same length.  Raise on mismatch."""
    lengths = {
        "video_frames": len(video_frames),
        "players": len(tracks["players"]),
        "referees": len(tracks["referees"]),
        "ball": len(tracks["ball"]),
        "camera_movement": len(camera_movement_per_frame),
    }
    if team_ball_control is not None:
        lengths["team_ball_control"] = len(team_ball_control)

    if debug:
        print(f"[DEBUG] Pipeline lengths: {lengths}", file=sys.stderr)

    unique = set(lengths.values())
    if len(unique) != 1:
        raise RuntimeError(
            f"Frame-count mismatch across pipeline arrays: {lengths}. "
            f"Cache likely belongs to another video — rerun without --use-cache."
        )


# ── Main ───────────────────────────────────────────────────────────────────

def main(cfg: PipelineConfig | None = None):
    if cfg is None:
        cfg = parse_args()

    if not cfg.input_video.exists():
        raise FileNotFoundError(f"Video file not found: {cfg.input_video}")
    if not cfg.model_path.exists():
        raise FileNotFoundError(f"Model file not found: {cfg.model_path}")

    cfg.cache_dir.mkdir(parents=True, exist_ok=True)
    cfg.output_video.parent.mkdir(parents=True, exist_ok=True)

    # ── Calibration resolution ─────────────────────────────────────────
    cal_key = resolve_calibration_key(str(cfg.input_video), cfg.calibration_key)
    calibration = load_calibration(cal_key)
    has_calibration = calibration is not None
    run_speed_distance = cfg.enable_speed_distance and has_calibration

    if cfg.debug:
        print(f"[DEBUG] input_video     = {cfg.input_video}", file=sys.stderr)
        print(f"[DEBUG] calibration_key = {cal_key}  found={has_calibration}", file=sys.stderr)
        print(f"[DEBUG] speed/distance  = {run_speed_distance}", file=sys.stderr)
        print(f"[DEBUG] use_cache       = {cfg.use_cache}", file=sys.stderr)

    if not has_calibration:
        print(f"[INFO] No calibration for '{cal_key}' — speed/distance will be skipped.",
              file=sys.stderr)

    # 1) Read video
    video_frames, fps = read_video(str(cfg.input_video))
    if not video_frames:
        raise RuntimeError(f"No frames read from {cfg.input_video}")
    print(f"[INFO] Read {len(video_frames)} frames at {fps:.2f} FPS", file=sys.stderr)

    # 2) Init tracker
    tracker = Tracker(str(cfg.model_path), frame_rate=int(round(fps)))

    # 3) Detection + tracking (with stub validation)
    stub_path = str(cfg.cache_dir / "track_stubs.pkl")
    tracks = tracker.get_object_tracks(
        video_frames,
        read_from_stub=cfg.use_cache,
        stub_path=stub_path,
    )

    # Validate stub matched — if not, the tracker already recomputed
    for key in ("players", "referees", "ball"):
        if len(tracks[key]) != len(video_frames):
            print(f"[WARN] tracks['{key}'] length {len(tracks[key])} != "
                  f"{len(video_frames)} frames — truncating to match.", file=sys.stderr)
            tracks[key] = tracks[key][:len(video_frames)]

    # 4) Add basic positions
    tracker.add_position_to_tracks(tracks)

    # 5) Camera movement estimation
    camera_movement_estimator = CameraMovementEstimator(video_frames[0])
    cam_stub_path = str(cfg.cache_dir / "camera_movement_stub.pkl")
    camera_movement_per_frame = camera_movement_estimator.get_camera_movement(
        video_frames,
        read_from_stub=cfg.use_cache,
        stub_path=cam_stub_path,
    )

    # 6) Align all lengths strictly
    frame_count = min(
        len(video_frames),
        len(camera_movement_per_frame),
        len(tracks["players"]),
        len(tracks["referees"]),
        len(tracks["ball"]),
    )
    video_frames = video_frames[:frame_count]
    camera_movement_per_frame = camera_movement_per_frame[:frame_count]
    for key in ("players", "referees", "ball"):
        tracks[key] = tracks[key][:frame_count]

    if cfg.debug:
        print(f"[DEBUG] Aligned frame_count = {frame_count}", file=sys.stderr)

    # 7) Apply camera-motion compensation
    camera_movement_estimator.add_adjust_positions_to_tracks(tracks, camera_movement_per_frame)

    # 8) View transformer — only with valid calibration
    if has_calibration:
        view_transformer = ViewTransformer(
            pixel_vertices=calibration["pixel_vertices"],
            court_width=calibration.get("court_width"),
            court_length=calibration.get("court_length"),
        )
    else:
        view_transformer = ViewTransformer(pixel_vertices=None)  # disabled

    view_transformer.add_transformed_position_to_tracks(tracks)

    # 9) Interpolate ball positions
    tracks["ball"] = tracker.interpolate_ball_positions(tracks["ball"])

    # 10) Speed + distance estimation (gated)
    speed_and_distance_estimator = SpeedAndDistance_Estimator(
        frame_rate=fps,
        frame_window=cfg.frame_window,
        max_speed_kmh=cfg.max_speed_kmh,
    )
    if run_speed_distance:
        speed_and_distance_estimator.add_speed_and_distance_to_tracks(tracks)
    else:
        print("[INFO] Skipping speed/distance — calibration unavailable or disabled.",
              file=sys.stderr)

    # 11) Team assignment (multi-frame colour clustering)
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

    for frame_num, player_track in enumerate(tracks["players"]):
        for player_id, track in player_track.items():
            team = team_assigner.get_player_team(
                video_frames[frame_num],
                track["bbox"],
                player_id,
            )
            tracks["players"][frame_num][player_id]["team"] = team
            tracks["players"][frame_num][player_id]["team_color"] = team_assigner.team_colors[team]

    # 12) Jersey number recognition (multi-frame voting)
    print("[INFO] Running jersey number recognition...", file=sys.stderr)
    jersey_recogniser = JerseyRecogniser(
        conf_threshold=0.5,
        min_votes=8,
        min_vote_ratio=0.35,
    )

    for frame_num, player_track in enumerate(tracks["players"]):
        for player_id, track in player_track.items():
            crop = jersey_recogniser.extract_crop(video_frames[frame_num], track["bbox"])
            if crop is not None:
                jersey_recogniser.update_track(player_id, crop)

    jersey_numbers = jersey_recogniser.get_all_jersey_numbers()
    assigned_count = sum(1 for v in jersey_numbers.values() if v is not None)
    print(f"[INFO] Jersey numbers assigned: {assigned_count}/{len(jersey_numbers)} tracks",
          file=sys.stderr)

    for frame_num, player_track in enumerate(tracks["players"]):
        for player_id in player_track:
            jnum = jersey_numbers.get(player_id)
            if jnum is not None:
                tracks["players"][frame_num][player_id]["jersey_number"] = jnum

    # 13) Ball control assignment (3-state: team1 / team2 / unknown)
    player_assigner = PlayerBallAssigner()
    team_ball_control = []
    _possession_player = -1
    _possession_hold_frames = 0
    _HOLD_THRESHOLD = 3
    # 0 = unknown/contested, 1 = team 1, 2 = team 2

    for frame_num, player_track in enumerate(tracks["players"]):
        ball_dict = tracks["ball"][frame_num]
        ball_track = None
        if ball_dict:
            ball_track = next(iter(ball_dict.values()))

        if ball_track is None:
            # Ball not detected → unknown
            team_ball_control.append(0)
            _possession_hold_frames = 0
            _possession_player = -1
            continue

        ball_bbox = ball_track.get("bbox")
        if ball_bbox is None:
            team_ball_control.append(0)
            _possession_hold_frames = 0
            _possession_player = -1
            continue

        assigned_player = player_assigner.assign_ball_to_player(player_track, ball_bbox)

        if assigned_player != -1:
            if assigned_player == _possession_player:
                _possession_hold_frames += 1
            else:
                _possession_hold_frames = 1
                _possession_player = assigned_player

            if _possession_hold_frames >= _HOLD_THRESHOLD:
                team_id = tracks["players"][frame_num].get(assigned_player, {}).get("team")
                if team_id is not None:
                    tracks["players"][frame_num][assigned_player]["has_ball"] = True
                    team_ball_control.append(team_id)
                else:
                    team_ball_control.append(0)
            else:
                # Hold not yet reached → unknown/contested
                team_ball_control.append(0)
        else:
            # No player close enough → loose ball / unknown
            _possession_hold_frames = 0
            _possession_player = -1
            team_ball_control.append(0)

    team_ball_control = np.array(team_ball_control)

    # 14) Validate before drawing
    validate_pipeline_lengths(
        video_frames, tracks, camera_movement_per_frame,
        team_ball_control, debug=cfg.debug,
    )

    # 15) Draw final output
    output_video_frames = tracker.draw_annotations(video_frames, tracks, team_ball_control)
    output_video_frames = camera_movement_estimator.draw_camera_movement(
        output_video_frames, camera_movement_per_frame
    )
    if run_speed_distance:
        speed_and_distance_estimator.draw_speed_and_distance(output_video_frames, tracks)

    # 16) Frame validation before saving
    if cfg.debug and output_video_frames:
        ref = output_video_frames[0]
        bad = 0
        for i, f in enumerate(output_video_frames):
            if f is None:
                print(f"[BAD] Frame {i} is None", file=sys.stderr); bad += 1
            elif f.shape[:2] != ref.shape[:2]:
                print(f"[BAD] Frame {i} size mismatch: {f.shape[:2]} vs {ref.shape[:2]}", file=sys.stderr); bad += 1
            elif f.dtype != ref.dtype:
                print(f"[BAD] Frame {i} dtype mismatch: {f.dtype} vs {ref.dtype}", file=sys.stderr); bad += 1
        print(f"[DEBUG] output_frames={len(output_video_frames)}, "
              f"first_frame_shape={ref.shape}, dtype={ref.dtype}, "
              f"total_bad_frames={bad}", file=sys.stderr)

    # 17) Save video (using actual input fps)
    out_path = str(cfg.output_video)
    save_video(output_video_frames, out_path, fps=fps)
    print(f"[INFO] Saved output: {out_path}", file=sys.stderr)


if __name__ == "__main__":
    main()