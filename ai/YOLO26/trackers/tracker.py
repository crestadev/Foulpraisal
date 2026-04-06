from ultralytics import YOLO
import pickle
import os
import numpy as np
import pandas as pd
import cv2
import sys
from pathlib import Path
from types import SimpleNamespace

# --- Resolve project paths so imports work regardless of cwd ---
_TRACKER_DIR = Path(__file__).resolve().parent          # YOLO26/trackers
_YOLO26_DIR = _TRACKER_DIR.parent                       # YOLO26/
_AI_ROOT = _YOLO26_DIR.parent                           # ai/
_BYTETRACK_ROOT = _AI_ROOT / "ByteTrack"
_SCRIPTS_DIR = _AI_ROOT / "scripts"

for _p in [str(_YOLO26_DIR), str(_BYTETRACK_ROOT), str(_SCRIPTS_DIR)]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

from utils import get_center_of_bbox, get_bbox_width, get_foot_position

# Custom ByteTrack with ReID fusion (replaces supervision.ByteTrack)
from yolox.tracker.byte_tracker import BYTETracker, BaseTrack

# Deep ReID feature extractor (OSNet)
from deep_reid_extractor import DeepReIDExtractor


# ---------------------------------------------------------------------------
# Ball Kalman Filter – smooths position, predicts through gaps
# ---------------------------------------------------------------------------
class BallKalmanTracker:
    """
    Lightweight Kalman filter for ball tracking.

    State vector:  [cx, cy, w, h, vx, vy, vw, vh]
    Measurement:   [cx, cy, w, h]   (centre-x, centre-y, width, height)

    The ball is small and fast-moving, so we use much higher process noise
    than a person tracker.  When no detection is available we coast using
    the predicted state (up to ``max_coast`` consecutive frames).
    """

    def __init__(self, max_coast: int = 8):
        self.max_coast = max_coast  # max frames to coast without a detection
        self._init = False
        self.coast_count = 0

        ndim = 4
        dt = 1.0

        # Transition matrix  F  (constant velocity)
        self.F = np.eye(2 * ndim)
        for i in range(ndim):
            self.F[i, ndim + i] = dt

        # Observation matrix  H
        self.H = np.eye(ndim, 2 * ndim)

        # State + covariance
        self.x = np.zeros(2 * ndim)
        self.P = np.eye(2 * ndim)

        # Noise – tuned for a small, fast ball
        q_pos = 15.0   # px  position process noise
        q_vel = 25.0   # px/frame  velocity process noise
        self.Q = np.diag([q_pos, q_pos, 3.0, 3.0,
                          q_vel, q_vel, 5.0, 5.0]) ** 2

        r_pos = 6.0    # px  measurement noise
        self.R = np.diag([r_pos, r_pos, 4.0, 4.0]) ** 2

    # ----- helpers -----
    @staticmethod
    def _xyxy_to_cxcywh(xyxy):
        x1, y1, x2, y2 = xyxy
        return np.array([(x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1])

    @staticmethod
    def _cxcywh_to_xyxy(cxcywh):
        cx, cy, w, h = cxcywh
        return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]

    # ----- API -----
    def predict(self):
        """Predict next state.  Returns predicted bbox [x1,y1,x2,y2] or None."""
        if not self._init:
            return None
        self.x = self.F @ self.x
        self.P = self.F @ self.P @ self.F.T + self.Q
        # Clamp width/height to positive
        self.x[2] = max(self.x[2], 4.0)
        self.x[3] = max(self.x[3], 4.0)
        return self._cxcywh_to_xyxy(self.x[:4])

    def update(self, xyxy_or_none):
        """
        Update with a detection (or None if no detection this frame).

        Returns the best-estimate bbox [x1,y1,x2,y2] or None if coasting
        has exceeded ``max_coast``.
        """
        pred_bbox = self.predict()

        if xyxy_or_none is not None:
            z = self._xyxy_to_cxcywh(xyxy_or_none)
            if not self._init:
                # First detection – initialise
                self.x[:4] = z
                self.x[4:] = 0.0
                self.P = np.eye(8) * 100.0
                self._init = True
                self.coast_count = 0
                return list(xyxy_or_none)

            # Standard Kalman update
            y = z - self.H @ self.x                        # innovation
            S = self.H @ self.P @ self.H.T + self.R        # innovation cov
            K = self.P @ self.H.T @ np.linalg.inv(S)       # Kalman gain
            self.x = self.x + K @ y
            self.P = (np.eye(8) - K @ self.H) @ self.P
            self.x[2] = max(self.x[2], 4.0)
            self.x[3] = max(self.x[3], 4.0)
            self.coast_count = 0
            return self._cxcywh_to_xyxy(self.x[:4])

        else:
            # No detection – coast
            self.coast_count += 1
            if self.coast_count > self.max_coast or pred_bbox is None:
                return None
            return pred_bbox


class _TrackerArgs:
    """Arguments expected by BYTETracker.__init__()."""
    track_thresh = 0.05     # low threshold lets ByteTrack's two-stage handle it
    track_buffer = 180      # ~7 s at 25 fps  – keeps lost tracks longer
    match_thresh = 1.0      # permissive; actual gating done via appearance
    mot20 = False


class Tracker:
    def __init__(self, model_path, w_iou=0.50, w_app=0.50, app_thresh=0.50,
                 reid_model='osnet_x0_25', frame_rate=25,
                 player_conf=0.40, referee_conf=0.40, ball_conf=0.12):
        """
        YOLO26 detector + custom ByteTrack tracker with DeepReID appearance fusion.

        Args:
            model_path:  Path to the YOLO model weights.
            w_iou:       IoU weight in the cost matrix    (best: 0.50).
            w_app:       Appearance weight in cost matrix  (best: 0.50).
            app_thresh:  Appearance gating threshold        (best: 0.50).
            reid_model:  OSNet variant for ReID features.
            frame_rate:  Video frame rate (used for track buffer sizing).
            player_conf: Minimum confidence for player/goalkeeper detections.
            referee_conf: Minimum confidence for referee detections.
            ball_conf:   Minimum confidence for ball detections.
        """
        self.model = YOLO(model_path)
        self.frame_rate = frame_rate

        # Detection confidence thresholds (football-tuned)
        self.player_conf = player_conf
        self.referee_conf = referee_conf
        self.ball_conf = ball_conf

        # Per-track class voting to stabilise player vs referee assignment
        self._track_class_votes = {}   # {track_id: {"player": n, "referee": n}}

        # Store tracker config so we can create fresh instances per run
        self._tracker_args = _TrackerArgs()
        self._w_iou = w_iou
        self._w_app = w_app
        self._app_thresh = app_thresh

        # Create the ByteTrack tracker (with ReID fusion support)
        self.tracker = BYTETracker(
            self._tracker_args,
            frame_rate=frame_rate,
            w_iou=w_iou,
            w_app=w_app,
            app_thresh=app_thresh,
        )

        # Initialise the Deep ReID feature extractor (OSNet)
        print(f"[Tracker] Initialising DeepReID extractor ({reid_model}) ...")
        self.reid_extractor = DeepReIDExtractor(model_name=reid_model)

        # Ball Kalman filter for temporal smoothing
        self.ball_tracker = BallKalmanTracker(max_coast=8)

        print(f"[Tracker] ByteTrack+ReID ready  w_iou={w_iou}  w_app={w_app}  app_thresh={app_thresh}")

    def add_position_to_tracks(self, tracks):
        for object_name, object_tracks in tracks.items():
            for frame_num, track in enumerate(object_tracks):
                for track_id, track_info in track.items():
                    bbox = track_info['bbox']
                    if object_name == 'ball':
                        position = get_center_of_bbox(bbox)
                    else:
                        position = get_foot_position(bbox)
                    tracks[object_name][frame_num][track_id]['position'] = position

    def interpolate_ball_positions(self, ball_positions):
        ball_positions = [x.get(1, {}).get('bbox', []) for x in ball_positions]

        # If no ball was detected in any frame, return empty tracks as-is
        if not any(ball_positions):
            return [{1: {"bbox": [0, 0, 0, 0]}} for _ in ball_positions]

        df_ball_positions = pd.DataFrame(ball_positions, columns=['x1', 'y1', 'x2', 'y2'])

        # Interpolate missing values
        df_ball_positions = df_ball_positions.interpolate()
        df_ball_positions = df_ball_positions.bfill()

        ball_positions = [{1: {"bbox": x}} for x in df_ball_positions.to_numpy().tolist()]
        return ball_positions

    def detect_frames(self, frames):
        batch_size = 20
        detections = []
        for i in range(0, len(frames), batch_size):
            detections_batch = self.model.predict(frames[i:i + batch_size], conf=0.1)
            detections += detections_batch
        return detections

    def get_object_tracks(self, frames, read_from_stub=False, stub_path=None):
        """Run detection + tracking (with DeepReID appearance fusion).

        Pipeline per frame:
          1. YOLO detection
          2. Separate ball (best-conf pick, no tracking) from humans
          3. Merge goalkeeper → player class
          4. Extract DeepReID features for human bboxes
          5. Feed human dets + features into custom BYTETracker
          6. Map tracked outputs back to player / referee

        Returns:
            dict with keys "players", "referees", "ball" – each a list of
            per-frame dicts  {track_id: {"bbox": [x1,y1,x2,y2]}}.
        """

        if read_from_stub and stub_path is not None and os.path.exists(stub_path):
            with open(stub_path, 'rb') as f:
                tracks = pickle.load(f)
            # Validate stub matches current video length
            expected = len(frames)
            stub_len = len(tracks.get("players", []))
            if stub_len == expected:
                print(f"[Tracker] Loaded stub ({stub_len} frames)", file=__import__('sys').stderr)
                return tracks
            else:
                print(f"[Tracker] Stub length mismatch ({stub_len} vs {expected} frames) "
                      f"— recomputing.", file=__import__('sys').stderr)

        # Reset track ID counter so IDs start from 1 for each new video
        BaseTrack._count = 0
        self._track_class_votes = {}

        # Create a fresh tracker instance for this video
        self.tracker = BYTETracker(
            self._tracker_args,
            frame_rate=self.frame_rate,
            w_iou=self._w_iou,
            w_app=self._w_app,
            app_thresh=self._app_thresh,
        )

        # Fresh ball Kalman filter for this video
        self.ball_tracker = BallKalmanTracker(max_coast=8)

        detections = self.detect_frames(frames)

        tracks = {
            "players": [],
            "referees": [],
            "ball": []
        }

        num_frames = len(detections)
        for frame_num, detection in enumerate(detections):
            cls_names = detection.names                           # {0: 'player', ...}
            cls_names_inv = {v: k for k, v in cls_names.items()}  # {'player': 0, ...}

            # --- raw arrays from YOLO result ---
            boxes = detection.boxes
            xyxy_all = boxes.xyxy.cpu().numpy()      # (N, 4)
            conf_all = boxes.conf.cpu().numpy()      # (N,)
            cls_all = boxes.cls.cpu().numpy().astype(int)  # (N,)

            # Merge goalkeeper → player
            if "goalkeeper" in cls_names_inv and "player" in cls_names_inv:
                gk_id = cls_names_inv["goalkeeper"]
                p_id = cls_names_inv["player"]
                cls_all = np.where(cls_all == gk_id, p_id, cls_all)

            # ----- 1) BALL: Kalman-filtered tracking -----
            raw_ball_bbox = None
            raw_ball_conf = -1.0
            if "ball" in cls_names_inv:
                ball_cls = cls_names_inv["ball"]
                for i in range(len(cls_all)):
                    if cls_all[i] != ball_cls:
                        continue
                    if conf_all[i] >= self.ball_conf and conf_all[i] > raw_ball_conf:
                        raw_ball_conf = conf_all[i]
                        raw_ball_bbox = xyxy_all[i].tolist()

            # Feed detection (or None) into ball Kalman filter
            best_ball_bbox = self.ball_tracker.update(raw_ball_bbox)

            # ----- 2) HUMANS: filter players + referees for tracking -----
            human_indices = []
            human_class_names = []  # parallel list – "player" or "referee"
            for i in range(len(cls_all)):
                name = cls_names.get(int(cls_all[i]), str(cls_all[i]))
                if name == "player" and conf_all[i] >= self.player_conf:
                    human_indices.append(i)
                    human_class_names.append("player")
                elif name == "referee" and conf_all[i] >= self.referee_conf:
                    human_indices.append(i)
                    human_class_names.append("referee")

            # ----- 3) Prepare data for BYTETracker.update() -----
            tracks["players"].append({})
            tracks["referees"].append({})
            tracks["ball"].append({})

            if len(human_indices) > 0:
                h_xyxy = xyxy_all[human_indices]        # (M, 4)
                h_conf = conf_all[human_indices]        # (M,)

                # BYTETracker expects (M, 5): [x1, y1, x2, y2, score]
                dets_for_tracker = np.column_stack([h_xyxy, h_conf]).astype(np.float32)

                # Extract DeepReID appearance features for these bboxes
                frame_img = frames[frame_num]
                reid_features = self.reid_extractor.extract(frame_img, h_xyxy)  # (M, 512)

                h_frame, w_frame = frame_img.shape[:2]
                img_info = [h_frame, w_frame]
                img_size = [h_frame, w_frame]   # no rescaling – same as img_info

                # Run ByteTrack with ReID features
                output_stracks = self.tracker.update(
                    dets_for_tracker, img_info, img_size, det_features=reid_features
                )

                # Map tracked outputs → players / referees
                # We need to figure out what class each tracked bbox belongs to.
                # Match each output STrack back to the closest input detection.
                for strack in output_stracks:
                    tlbr = strack.tlbr  # [x1, y1, x2, y2]
                    track_id = strack.track_id
                    bbox = tlbr.tolist()

                    # Find best-matching input detection to recover the class
                    frame_cls = "player"  # default for this frame
                    best_iou = -1.0
                    for idx_j, h_idx in enumerate(human_indices):
                        iou_val = self._bbox_iou(tlbr, xyxy_all[h_idx])
                        if iou_val > best_iou:
                            best_iou = iou_val
                            frame_cls = human_class_names[idx_j]

                    # Accumulate class votes per track — prevents flickering
                    if track_id not in self._track_class_votes:
                        self._track_class_votes[track_id] = {"player": 0, "referee": 0}
                    self._track_class_votes[track_id][frame_cls] += 1
                    votes = self._track_class_votes[track_id]
                    stable_cls = "player" if votes["player"] >= votes["referee"] else "referee"

                    if stable_cls == "player":
                        tracks["players"][frame_num][track_id] = {"bbox": bbox}
                    else:
                        tracks["referees"][frame_num][track_id] = {"bbox": bbox}
            else:
                # No human detections – still call tracker so it updates internal state
                frame_img = frames[frame_num]
                h_frame, w_frame = frame_img.shape[:2]
                self.tracker.update(
                    np.empty((0, 5), dtype=np.float32),
                    [h_frame, w_frame], [h_frame, w_frame], None
                )

            # Store ball (track_id fixed = 1)
            if best_ball_bbox is not None:
                tracks["ball"][frame_num][1] = {"bbox": best_ball_bbox}

            # Progress logging
            if frame_num % 100 == 0 or frame_num == num_frames - 1:
                n_p = len(tracks["players"][frame_num])
                n_r = len(tracks["referees"][frame_num])
                has_b = best_ball_bbox is not None
                print(f"[Tracker] frame {frame_num+1}/{num_frames}  "
                      f"players={n_p}  refs={n_r}  ball={'yes' if has_b else 'no'}")

        if stub_path is not None:
            with open(stub_path, 'wb') as f:
                pickle.dump(tracks, f)

        return tracks

    @staticmethod
    def _bbox_iou(box_a, box_b):
        """Compute IoU between two [x1,y1,x2,y2] boxes."""
        x1 = max(box_a[0], box_b[0])
        y1 = max(box_a[1], box_b[1])
        x2 = min(box_a[2], box_b[2])
        y2 = min(box_a[3], box_b[3])
        inter = max(0, x2 - x1) * max(0, y2 - y1)
        area_a = max(0, box_a[2] - box_a[0]) * max(0, box_a[3] - box_a[1])
        area_b = max(0, box_b[2] - box_b[0]) * max(0, box_b[3] - box_b[1])
        union = area_a + area_b - inter
        return inter / union if union > 0 else 0.0

    # ---- Visualization: thin delegates to trackers/visualization.py ----

    def draw_ellipse(self, frame, bbox, color, track_id=None, jersey_number=None):
        from .visualization import draw_ellipse as _draw_ellipse
        return _draw_ellipse(frame, bbox, color, track_id, jersey_number)

    def draw_triangle(self, frame, bbox, color):
        from .visualization import draw_triangle as _draw_triangle
        return _draw_triangle(frame, bbox, color)

    def draw_team_ball_control(self, frame, frame_num, team_ball_control):
        from .visualization import draw_team_ball_control as _draw_team_ball_control
        return _draw_team_ball_control(frame, frame_num, team_ball_control)

    def draw_annotations(self, video_frames, tracks, team_ball_control):
        from .visualization import draw_annotations as _draw_annotations
        return _draw_annotations(video_frames, tracks, team_ball_control)