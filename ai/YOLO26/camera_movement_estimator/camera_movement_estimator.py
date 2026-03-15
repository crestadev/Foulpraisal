import pickle
import cv2
import numpy as np
import os
import sys
from pathlib import Path

_THIS_DIR = Path(__file__).resolve().parent
_YOLO26_DIR = _THIS_DIR.parent
if str(_YOLO26_DIR) not in sys.path:
    sys.path.insert(0, str(_YOLO26_DIR))
from utils import measure_distance, measure_xy_distance


class CameraMovementEstimator:
    """Estimate per-frame camera pan using Lucas-Kanade optical flow.

    Uses median displacement of tracked features (instead of maximum)
    to reject outlier points that would otherwise corrupt the estimate.
    """

    MIN_CONSISTENT_FEATURES = 4   # need at least this many tracked points

    def __init__(self, frame):
        self.minimum_distance = 5

        self.lk_params = dict(
            winSize=(15, 15),
            maxLevel=2,
            criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 10, 0.03),
        )

        first_frame_grayscale = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        h, w = first_frame_grayscale.shape[:2]

        mask_features = np.zeros_like(first_frame_grayscale)
        left_strip = max(1, int(w * 0.02))
        right_start = int(w * 0.85)
        right_end = min(w, int(w * 1.0))
        mask_features[:, 0:left_strip] = 1
        mask_features[:, right_start:right_end] = 1

        self.features = dict(
            maxCorners=100,
            qualityLevel=0.3,
            minDistance=3,
            blockSize=7,
            mask=mask_features,
        )

    def add_adjust_positions_to_tracks(self, tracks, camera_movement_per_frame):
        for obj_name, object_tracks in tracks.items():
            for frame_num, track in enumerate(object_tracks):
                for track_id, track_info in track.items():
                    position = track_info.get('position')
                    if position is None:
                        tracks[obj_name][frame_num][track_id]['position_adjusted'] = None
                        continue
                    camera_movement = camera_movement_per_frame[frame_num]
                    position_adjusted = (
                        position[0] - camera_movement[0],
                        position[1] - camera_movement[1],
                    )
                    tracks[obj_name][frame_num][track_id]['position_adjusted'] = position_adjusted

    def get_camera_movement(self, frames, read_from_stub=False, stub_path=None):
        # Stub validation: only load if frame count matches
        if read_from_stub and stub_path is not None and os.path.exists(stub_path):
            with open(stub_path, 'rb') as f:
                cached = pickle.load(f)
            if isinstance(cached, list) and len(cached) == len(frames):
                print(f"[Camera] Loaded stub ({len(cached)} frames)", file=sys.stderr)
                return cached
            else:
                print(f"[Camera] Stub length mismatch ({len(cached) if isinstance(cached, list) else '?'} "
                      f"vs {len(frames)} frames) — recomputing.", file=sys.stderr)

        camera_movement = [[0, 0] for _ in range(len(frames))]

        old_gray = cv2.cvtColor(frames[0], cv2.COLOR_BGR2GRAY)
        old_features = cv2.goodFeaturesToTrack(old_gray, **self.features)

        for frame_num in range(1, len(frames)):
            frame_gray = cv2.cvtColor(frames[frame_num], cv2.COLOR_BGR2GRAY)

            if old_features is None or len(old_features) < self.MIN_CONSISTENT_FEATURES:
                old_features = cv2.goodFeaturesToTrack(frame_gray, **self.features)
                old_gray = frame_gray.copy()
                continue

            new_features, status, _ = cv2.calcOpticalFlowPyrLK(
                old_gray, frame_gray, old_features, None, **self.lk_params
            )

            if new_features is None or status is None:
                old_features = cv2.goodFeaturesToTrack(frame_gray, **self.features)
                old_gray = frame_gray.copy()
                continue

            # Keep only successfully tracked points
            good = status.ravel() == 1
            if good.sum() < self.MIN_CONSISTENT_FEATURES:
                old_features = cv2.goodFeaturesToTrack(frame_gray, **self.features)
                old_gray = frame_gray.copy()
                continue

            new_good = new_features[good]
            old_good = old_features[good]

            # Compute per-point displacements
            dx = new_good[:, 0, 0] - old_good[:, 0, 0]
            dy = new_good[:, 0, 1] - old_good[:, 0, 1]

            # Use median to reject outliers
            median_dx = float(np.median(dx))
            median_dy = float(np.median(dy))
            median_dist = (median_dx ** 2 + median_dy ** 2) ** 0.5

            if median_dist > self.minimum_distance:
                camera_movement[frame_num] = [median_dx, median_dy]
                old_features = cv2.goodFeaturesToTrack(frame_gray, **self.features)

            old_gray = frame_gray.copy()

        if stub_path is not None:
            os.makedirs(os.path.dirname(stub_path) if os.path.dirname(stub_path) else '.', exist_ok=True)
            with open(stub_path, 'wb') as f:
                pickle.dump(camera_movement, f)

        return camera_movement

    def draw_camera_movement(self, frames, camera_movement_per_frame):
        for frame_num, frame in enumerate(frames):
            if frame_num >= len(camera_movement_per_frame):
                continue
            x1, y1, x2, y2 = 0, 0, min(500, frame.shape[1]), min(100, frame.shape[0])
            if x2 > x1 and y2 > y1:
                roi = frame[y1:y2, x1:x2]
                white_panel = np.full_like(roi, 255)
                alpha = 0.6
                cv2.addWeighted(white_panel, alpha, roi, 1 - alpha, 0, roi)

            x_movement, y_movement = camera_movement_per_frame[frame_num]
            cv2.putText(frame, f"Camera Movement X: {x_movement:.2f}",
                        (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 0), 3)
            cv2.putText(frame, f"Camera Movement Y: {y_movement:.2f}",
                        (10, 60), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 0), 3)

        return frames
