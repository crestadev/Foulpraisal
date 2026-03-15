import cv2
import math
import sys
from pathlib import Path

_YOLO26_DIR = Path(__file__).resolve().parent.parent
if str(_YOLO26_DIR) not in sys.path:
    sys.path.insert(0, str(_YOLO26_DIR))
from utils import measure_distance, get_foot_position

# ── Movement metric configuration ──────────────────────────────────
# All thresholds are configurable here rather than buried in logic.
MOVEMENT_CONFIG = {
    "frame_window": 12,                   # measurement window size in frames
    "max_valid_speed_kmh": 40.0,          # reject frame displacements above this
    "max_valid_frame_displacement_m": 6.0, # reject single-window jumps above this
                                           # (must be >= max_speed/3.6 * window/fps)
    "sprint_start_kmh": 21.0,             # enter sprint state above this
    "sprint_end_kmh": 17.0,               # leave sprint state below this (hysteresis)
    "min_sprint_frames": 6,               # minimum consecutive frames in sprint to count
}


class SpeedAndDistance_Estimator:
    def __init__(self, frame_rate=25, frame_window=None, max_speed_kmh=None):
        self.frame_window = frame_window or MOVEMENT_CONFIG["frame_window"]
        self.frame_rate = frame_rate
        self.max_speed_kmh = max_speed_kmh or MOVEMENT_CONFIG["max_valid_speed_kmh"]
        self.max_displacement = MOVEMENT_CONFIG["max_valid_frame_displacement_m"]

        # Debug counters
        self._valid = 0
        self._skipped_no_transform = 0
        self._skipped_spike = 0
        self._skipped_displacement = 0
        self._skipped_no_track = 0
        self._skipped_nan = 0

    def add_speed_and_distance_to_tracks(self, tracks):
        total_distance = {}          # obj_name → track_id → cumulative metres
        self._valid = 0
        self._skipped_no_transform = 0
        self._skipped_spike = 0
        self._skipped_displacement = 0
        self._skipped_no_track = 0
        self._skipped_nan = 0

        for obj_name, object_tracks in tracks.items():
            if obj_name == "ball" or obj_name == "referees":
                continue
            number_of_frames = len(object_tracks)

            for frame_num in range(0, number_of_frames, self.frame_window):
                last_frame = min(frame_num + self.frame_window, number_of_frames - 1)
                if last_frame == frame_num:
                    continue

                for track_id in object_tracks[frame_num]:
                    if track_id not in object_tracks[last_frame]:
                        self._skipped_no_track += 1
                        continue

                    start_pos = object_tracks[frame_num][track_id].get('position_transformed')
                    end_pos = object_tracks[last_frame][track_id].get('position_transformed')

                    if start_pos is None or end_pos is None:
                        self._skipped_no_transform += 1
                        continue

                    # ── NaN / inf guard ─────────────────────────────
                    if (not math.isfinite(start_pos[0]) or not math.isfinite(start_pos[1]) or
                            not math.isfinite(end_pos[0]) or not math.isfinite(end_pos[1])):
                        self._skipped_nan += 1
                        continue

                    distance_covered = measure_distance(start_pos, end_pos)

                    # ── Displacement sanity filter ──────────────────
                    if distance_covered > self.max_displacement:
                        self._skipped_displacement += 1
                        continue

                    time_elapsed = (last_frame - frame_num) / self.frame_rate
                    if time_elapsed <= 0:
                        continue

                    speed_ms = distance_covered / time_elapsed
                    speed_kmh = speed_ms * 3.6

                    if speed_kmh > self.max_speed_kmh:
                        self._skipped_spike += 1
                        continue

                    self._valid += 1

                    if obj_name not in total_distance:
                        total_distance[obj_name] = {}
                    if track_id not in total_distance[obj_name]:
                        total_distance[obj_name][track_id] = 0.0

                    total_distance[obj_name][track_id] += distance_covered

                    # Write to the full inclusive range so per-frame
                    # queries and video overlays can read speed/distance.
                    # 'distance' = cumulative total so far (for overlay)
                    # 'distance_delta' = this window's displacement only
                    for fb in range(frame_num, last_frame + 1):
                        if track_id not in tracks[obj_name][fb]:
                            continue
                        tracks[obj_name][fb][track_id]['speed'] = speed_kmh
                        tracks[obj_name][fb][track_id]['distance'] = total_distance[obj_name][track_id]
                        tracks[obj_name][fb][track_id]['distance_delta'] = distance_covered

        print(f"[SpeedDist] valid={self._valid}  "
              f"skip_no_transform={self._skipped_no_transform}  "
              f"skip_spike={self._skipped_spike}  "
              f"skip_displacement={self._skipped_displacement}  "
              f"skip_nan={self._skipped_nan}  "
              f"skip_no_track={self._skipped_no_track}",
              file=sys.stderr)

    def draw_speed_and_distance(self, frames, tracks):
        output_frames = []
        for frame_num, frame in enumerate(frames):
            for obj_name, object_tracks in tracks.items():
                if obj_name == "ball" or obj_name == "referees":
                    continue
                if frame_num >= len(object_tracks):
                    continue
                for _, track_info in object_tracks[frame_num].items():
                    speed = track_info.get('speed')
                    distance = track_info.get('distance')
                    if speed is None or distance is None:
                        continue
                    bbox = track_info.get('bbox')
                    if bbox is None:
                        continue

                    position = get_foot_position(bbox)
                    pos = (int(position[0]), int(position[1]) + 40)
                    cv2.putText(frame, f"{speed:.1f} km/h", pos,
                                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 2)
                    cv2.putText(frame, f"{distance:.1f} m", (pos[0], pos[1] + 20),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 2)
            output_frames.append(frame)

        return output_frames