import numpy as np
import cv2
import math


class ViewTransformer:
    """Map pixel coordinates to real-world court coordinates (metres)
    via a perspective transform defined by four keypoints.

    Requires explicit calibration — will NOT silently fall back to a
    hard-coded default.  Construct with ``pixel_vertices=None`` to get
    a disabled transformer that sets every position to ``None``.
    """

    DEFAULT_COURT_WIDTH = 68
    DEFAULT_COURT_LENGTH = 23.32

    # Allow a small tolerance margin outside pitch bounds (metres)
    BOUNDS_TOLERANCE = 2.0

    def __init__(self, pixel_vertices=None,
                 court_width=None, court_length=None):
        """
        Args:
            pixel_vertices: (4, 2) array of pixel keypoints, or *None*
                to create a disabled (pass-through) transformer.
            court_width:  Real-world width  in metres (default 68).
            court_length: Real-world length in metres (default 23.32).
        """
        self.enabled = pixel_vertices is not None

        if not self.enabled:
            self.pixel_vertices = None
            self.perspective_transformer = None
            self.court_width = None
            self.court_length = None
            return

        self.court_width = court_width or self.DEFAULT_COURT_WIDTH
        self.court_length = court_length or self.DEFAULT_COURT_LENGTH

        self.pixel_vertices = np.array(pixel_vertices, dtype=np.float32)

        self.target_vertices = np.array([
            [0, self.court_width],
            [0, 0],
            [self.court_length, 0],
            [self.court_length, self.court_width],
        ], dtype=np.float32)

        self.perspective_transformer = cv2.getPerspectiveTransform(
            self.pixel_vertices, self.target_vertices,
        )

    # ── Pitch-bounds validation ────────────────────────────────────────

    def is_valid_pitch_position(self, x, y):
        """Check if a projected point lies within acceptable pitch bounds.

        Returns (is_valid, reason_if_invalid).
        """
        if x is None or y is None:
            return False, "null_coord"
        if not math.isfinite(x) or not math.isfinite(y):
            return False, "non_finite"
        tol = self.BOUNDS_TOLERANCE
        if x < -tol or x > self.court_length + tol:
            return False, "out_of_bounds_x"
        if y < -tol or y > self.court_width + tol:
            return False, "out_of_bounds_y"
        return True, None

    # ── Single-point transform ─────────────────────────────────────────

    def transform_point(self, point):
        """Transform a single pixel point → real-world coords.

        Returns *None* if the transformer is disabled or the point lies
        outside the source quadrilateral.
        """
        if not self.enabled:
            return None

        p = (int(point[0]), int(point[1]))
        is_inside = cv2.pointPolygonTest(self.pixel_vertices, p, False) >= 0
        if not is_inside:
            return None

        reshaped = point.reshape(-1, 1, 2).astype(np.float32)
        transformed = cv2.perspectiveTransform(reshaped, self.perspective_transformer)
        return transformed.reshape(-1, 2)

    def transform_point_validated(self, point):
        """Transform + validate. Returns (result, reject_reason).

        result is a 2-element list [x, y] or None.
        reject_reason is None on success, or a short string code.
        """
        if not self.enabled:
            return None, "disabled"

        if point is None:
            return None, "no_foot_point"

        pt = np.array(point, dtype=np.float32)
        p = (int(pt[0]), int(pt[1]))
        is_inside = cv2.pointPolygonTest(self.pixel_vertices, p, False) >= 0
        if not is_inside:
            return None, "outside_source_quad"

        reshaped = pt.reshape(-1, 1, 2)
        transformed = cv2.perspectiveTransform(reshaped, self.perspective_transformer)
        coords = transformed.squeeze().tolist()
        x, y = coords[0], coords[1]

        valid, reason = self.is_valid_pitch_position(x, y)
        if not valid:
            return None, reason

        return [round(x, 2), round(y, 2)], None

    # ── Bulk transform with diagnostics ────────────────────────────────

    def add_transformed_position_to_tracks(self, tracks):
        for object_name, object_tracks in tracks.items():
            for frame_num, track in enumerate(object_tracks):
                for track_id, track_info in track.items():
                    position = track_info.get('position_adjusted')
                    if position is None:
                        tracks[object_name][frame_num][track_id]['position_transformed'] = None
                        continue
                    position = np.array(position)
                    position_transformed = self.transform_point(position)
                    if position_transformed is not None:
                        position_transformed = position_transformed.squeeze().tolist()
                        # Validate pitch bounds
                        if self.court_width is not None:
                            valid, _ = self.is_valid_pitch_position(
                                position_transformed[0], position_transformed[1])
                            if not valid:
                                position_transformed = None
                    tracks[object_name][frame_num][track_id]['position_transformed'] = position_transformed