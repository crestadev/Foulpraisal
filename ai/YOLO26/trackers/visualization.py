"""
Visualisation helpers for the YOLO26 football tracker.

All functions are pure (frame-in → frame-out) so they are easy to test
and reuse outside the ``Tracker`` class.
"""

import cv2
import numpy as np

import sys
from pathlib import Path

_YOLO26_DIR = Path(__file__).resolve().parent.parent  # YOLO26/
if str(_YOLO26_DIR) not in sys.path:
    sys.path.insert(0, str(_YOLO26_DIR))

from utils import get_center_of_bbox, get_bbox_width


# ---------------------------------------------------------------------------
# Per-object annotations
# ---------------------------------------------------------------------------

def draw_ellipse(frame, bbox, color, track_id=None, jersey_number=None):
    """Draw a ground ellipse under the player plus optional ID / jersey label."""
    y2 = int(bbox[3])
    x_center, _ = get_center_of_bbox(bbox)
    width = get_bbox_width(bbox)

    cv2.ellipse(
        frame,
        center=(x_center, y2),
        axes=(int(width), int(0.35 * width)),
        angle=0.0,
        startAngle=-45,
        endAngle=235,
        color=color,
        thickness=2,
        lineType=cv2.LINE_4,
    )

    rectangle_width = 40
    rectangle_height = 20
    x1_rect = x_center - rectangle_width // 2
    x2_rect = x_center + rectangle_width // 2
    y1_rect = (y2 - rectangle_height // 2) + 15
    y2_rect = (y2 + rectangle_height // 2) + 15

    if track_id is not None:
        cv2.rectangle(
            frame,
            (int(x1_rect), int(y1_rect)),
            (int(x2_rect), int(y2_rect)),
            color,
            cv2.FILLED,
        )

        x1_text = x1_rect + 12
        if track_id > 99:
            x1_text -= 10

        cv2.putText(
            frame,
            f"{track_id}",
            (int(x1_text), int(y1_rect + 15)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (0, 0, 0),
            2,
        )

    # Jersey number label above the player
    if jersey_number is not None:
        label = f"#{jersey_number}"
        y_top = int(bbox[1])
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
        cv2.rectangle(
            frame,
            (x_center - tw // 2 - 4, y_top - th - 8),
            (x_center + tw // 2 + 4, y_top),
            (0, 0, 0),
            cv2.FILLED,
        )
        cv2.putText(
            frame,
            label,
            (x_center - tw // 2, y_top - 4),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (255, 255, 255),
            2,
        )

    return frame


def draw_triangle(frame, bbox, color):
    """Draw a small solid triangle above the bounding box (ball / possession)."""
    y = int(bbox[1])
    x, _ = get_center_of_bbox(bbox)

    triangle_points = np.array([
        [x, y],
        [x - 10, y - 20],
        [x + 10, y - 20],
    ])
    cv2.drawContours(frame, [triangle_points], 0, color, cv2.FILLED)
    cv2.drawContours(frame, [triangle_points], 0, (0, 0, 0), 2)

    return frame


# ---------------------------------------------------------------------------
# Possession / control overlay
# ---------------------------------------------------------------------------

def draw_team_ball_control(frame, frame_num, team_ball_control,
                           team_colors=None):
    """Draw a semi-transparent panel with cumulative possession percentages.

    Args:
        team_colors: optional dict {1: (B,G,R), 2: (B,G,R)} for colour dots.
    """
    fw = frame.shape[1]
    x1, y1 = fw - 520, 20
    x2, y2 = fw - 20, 160

    x1 = min(max(x1, 0), fw)
    x2 = min(max(x2, 0), fw)
    y1 = min(max(y1, 0), frame.shape[0])
    y2 = min(max(y2, 0), frame.shape[0])

    if x2 > x1 and y2 > y1:
        roi = frame[y1:y2, x1:x2]
        white_panel = np.full_like(roi, 255)
        alpha = 0.4
        cv2.addWeighted(white_panel, alpha, roi, 1 - alpha, 0, roi)

    team_ball_control_till_frame = team_ball_control[: frame_num + 1]
    team_1_num_frames = np.sum(team_ball_control_till_frame == 1)
    team_2_num_frames = np.sum(team_ball_control_till_frame == 2)
    total_frames = team_1_num_frames + team_2_num_frames

    if total_frames == 0:
        team_1 = team_2 = 50.0
    else:
        team_1 = team_1_num_frames / total_frames * 100
        team_2 = team_2_num_frames / total_frames * 100

    # Title
    cv2.putText(frame, "Ball Possession",
                (x1 + 20, y1 + 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)

    # Team 1 with colour dot
    t1_color = tuple(int(c) for c in team_colors.get(1, (0, 0, 255))) if team_colors else (0, 0, 255)
    cv2.circle(frame, (x1 + 30, y1 + 57), 10, t1_color, cv2.FILLED)
    cv2.circle(frame, (x1 + 30, y1 + 57), 10, (0, 0, 0), 2)
    cv2.putText(frame, f"Team 1: {team_1:.1f}%",
                (x1 + 50, y1 + 63), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)

    # Team 2 with colour dot
    t2_color = tuple(int(c) for c in team_colors.get(2, (255, 255, 255))) if team_colors else (255, 255, 255)
    cv2.circle(frame, (x1 + 30, y1 + 92), 10, t2_color, cv2.FILLED)
    cv2.circle(frame, (x1 + 30, y1 + 92), 10, (0, 0, 0), 2)
    cv2.putText(frame, f"Team 2: {team_2:.1f}%",
                (x1 + 50, y1 + 98), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)

    # Possession bar
    bar_x1, bar_y1 = x1 + 20, y1 + 112
    bar_w, bar_h = x2 - x1 - 40, 18
    if bar_w > 10 and total_frames > 0:
        t1_w = int(bar_w * team_1 / 100)
        cv2.rectangle(frame, (bar_x1, bar_y1), (bar_x1 + t1_w, bar_y1 + bar_h),
                      t1_color, cv2.FILLED)
        cv2.rectangle(frame, (bar_x1 + t1_w, bar_y1), (bar_x1 + bar_w, bar_y1 + bar_h),
                      t2_color, cv2.FILLED)
        cv2.rectangle(frame, (bar_x1, bar_y1), (bar_x1 + bar_w, bar_y1 + bar_h),
                      (0, 0, 0), 2)

    return frame


# ---------------------------------------------------------------------------
# Full-frame annotation pass (convenience wrapper)
# ---------------------------------------------------------------------------

def draw_annotations(video_frames, tracks, team_ball_control, team_colors=None):
    """Annotate every frame in *video_frames* with tracking overlays.

    Iterates over the safe common range — never crashes on length mismatch.
    """
    n_frames = len(video_frames)
    n_players = len(tracks.get("players", []))
    n_refs = len(tracks.get("referees", []))
    n_ball = len(tracks.get("ball", []))
    safe_len = min(n_frames, n_players, n_refs, n_ball)

    if safe_len < n_frames:
        print(f"[WARN] draw_annotations: frames={n_frames} but "
              f"players={n_players} refs={n_refs} ball={n_ball}. "
              f"Drawing only {safe_len} frames.", file=__import__('sys').stderr)

    # Auto-detect team colors from first frame's player data if not provided
    if team_colors is None:
        team_colors = {}
        if safe_len > 0:
            for player in tracks["players"][0].values():
                t = player.get("team")
                tc = player.get("team_color")
                if t is not None and tc is not None and t not in team_colors:
                    team_colors[t] = tuple(int(c) for c in tc)

    for frame_num in range(safe_len):
        frame = video_frames[frame_num]
        player_dict = tracks["players"][frame_num]
        ball_dict = tracks["ball"][frame_num]
        referee_dict = tracks["referees"][frame_num]

        # Players
        for track_id, player in player_dict.items():
            bbox = player.get("bbox")
            if bbox is None:
                continue
            color = player.get("team_color", (0, 0, 255))
            jersey_num = player.get("jersey_number", None)
            frame = draw_ellipse(frame, bbox, color, track_id,
                                 jersey_number=jersey_num)

            if player.get("has_ball", False):
                frame = draw_triangle(frame, bbox, (0, 0, 255))

        # Referees
        for _, referee in referee_dict.items():
            bbox = referee.get("bbox")
            if bbox is None:
                continue
            frame = draw_ellipse(frame, bbox, (0, 255, 255))

        # Ball
        for _, ball in ball_dict.items():
            bbox = ball.get("bbox")
            if bbox is None:
                continue
            frame = draw_triangle(frame, bbox, (0, 255, 0))

        # Possession panel with team colour indicators
        if team_ball_control is not None and frame_num < len(team_ball_control):
            frame = draw_team_ball_control(frame, frame_num, team_ball_control,
                                           team_colors=team_colors)

    return video_frames[:safe_len]
