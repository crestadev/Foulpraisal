"""
Calibration quality assessment.

Given image ↔ pitch point correspondences, computes:
  - homography via RANSAC
  - per-point reprojection error
  - aggregate quality metrics
  - point-distribution warnings
  - overall quality grade (excellent / good / weak / invalid)
"""
import math
import logging

logger = logging.getLogger(__name__)

# ── Quality thresholds (metres) ────────────────────────────────────
# Reprojection error is measured in pitch-metres after transforming
# image points through the homography and comparing to the declared
# pitch points.

EXCELLENT_AVG_ERROR = 1.0   # < 1 m average
GOOD_AVG_ERROR = 3.0        # < 3 m average
WEAK_AVG_ERROR = 8.0        # < 8 m average
# Anything above WEAK_AVG_ERROR → "invalid"

EXCELLENT_MAX_ERROR = 2.0
GOOD_MAX_ERROR = 5.0
WEAK_MAX_ERROR = 12.0


def assess_calibration(image_points, pitch_points, court_width=68.0, court_length=105.0):
    """
    Compute calibration quality metrics.

    Parameters
    ----------
    image_points : list of [x, y]
    pitch_points : list of [x, y]  (in metres on the pitch)
    court_width  : float
    court_length : float

    Returns
    -------
    dict with keys:
        quality        – "excellent" | "good" | "weak" | "invalid"
        avg_error      – float (metres)
        max_error      – float (metres)
        per_point      – list of {image, pitch, reprojected, error, is_inlier}
        inlier_count   – int
        outlier_count  – int
        warnings       – list of str
        homography     – list[list[float]] (3×3)  or None
        condition_number – float or None
    """
    try:
        import numpy as np
        import cv2
    except ImportError:
        return _fallback_result("opencv/numpy not available on server")

    n = min(len(image_points), len(pitch_points))
    if n < 4:
        return _fallback_result("Need at least 4 point pairs")

    src = np.array(image_points[:n], dtype=np.float64)
    dst = np.array(pitch_points[:n], dtype=np.float64)

    # ── Compute homography ──────────────────────────────────────────
    if n == 4:
        H, mask = cv2.findHomography(src, dst, 0)
        if H is not None:
            mask = np.ones(n, dtype=np.uint8)
    else:
        H, mask = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)

    if H is None:
        return _fallback_result("Homography computation failed — points may be collinear")

    if mask is not None:
        mask = mask.ravel()
    else:
        mask = np.ones(n, dtype=np.uint8)

    # ── Condition number (stability indicator) ──────────────────────
    try:
        cond = float(np.linalg.cond(H))
    except Exception:
        cond = None

    # ── Reprojection error ──────────────────────────────────────────
    src_h = np.hstack([src, np.ones((n, 1))])
    projected_h = (H @ src_h.T).T
    # Avoid division by zero
    w = projected_h[:, 2:3]
    w[np.abs(w) < 1e-12] = 1e-12
    projected = projected_h[:, :2] / w

    errors = np.linalg.norm(projected - dst, axis=1)

    per_point = []
    for i in range(n):
        per_point.append({
            "image": image_points[i],
            "pitch": pitch_points[i],
            "reprojected": [round(float(projected[i, 0]), 2), round(float(projected[i, 1]), 2)],
            "error": round(float(errors[i]), 3),
            "is_inlier": bool(mask[i]),
        })

    inlier_mask = mask.astype(bool)
    inlier_errors = errors[inlier_mask] if inlier_mask.any() else errors

    avg_error = float(inlier_errors.mean()) if len(inlier_errors) > 0 else float(errors.mean())
    max_error = float(inlier_errors.max()) if len(inlier_errors) > 0 else float(errors.max())

    inlier_count = int(inlier_mask.sum())
    outlier_count = n - inlier_count

    # ── Quality grade ───────────────────────────────────────────────
    quality = _grade(avg_error, max_error)

    # ── Warnings ────────────────────────────────────────────────────
    warnings = []

    if outlier_count > 0:
        warnings.append(
            f"{outlier_count} point(s) rejected as outlier(s) by RANSAC. "
            "Consider removing or re-clicking those points."
        )

    if n < 6:
        warnings.append(
            f"Only {n} points provided. 6–8 well-spread points recommended."
        )

    # Point distribution on the image
    _check_distribution(image_points[:n], "image", warnings)
    # Point distribution on the pitch
    _check_pitch_distribution(pitch_points[:n], court_width, court_length, warnings)

    # Condition number
    if cond is not None and cond > 1e6:
        warnings.append(
            "Homography matrix is poorly conditioned. "
            "Landmark choices may be nearly collinear or too clustered."
        )

    # High max error
    if max_error > GOOD_MAX_ERROR and quality != "invalid":
        worst = max(per_point, key=lambda p: p["error"])
        idx = per_point.index(worst) + 1
        warnings.append(
            f"Point #{idx} has high error ({worst['error']:.1f} m). "
            "Consider removing or re-clicking it."
        )

    return {
        "quality": quality,
        "avg_error": round(avg_error, 2),
        "max_error": round(max_error, 2),
        "per_point": per_point,
        "inlier_count": inlier_count,
        "outlier_count": outlier_count,
        "warnings": warnings,
        "homography": [[round(float(H[r, c]), 8) for c in range(3)] for r in range(3)],
        "condition_number": round(cond, 1) if cond is not None else None,
    }


# ─── Internal helpers ──────────────────────────────────────────────

def _grade(avg_err, max_err):
    if avg_err <= EXCELLENT_AVG_ERROR and max_err <= EXCELLENT_MAX_ERROR:
        return "excellent"
    if avg_err <= GOOD_AVG_ERROR and max_err <= GOOD_MAX_ERROR:
        return "good"
    if avg_err <= WEAK_AVG_ERROR and max_err <= WEAK_MAX_ERROR:
        return "weak"
    return "invalid"


def _check_distribution(points, label, warnings):
    """Warn if points are spatially clustered."""
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    x_range = max(xs) - min(xs)
    y_range = max(ys) - min(ys)
    full_range = max(x_range, y_range, 1)

    if x_range < full_range * 0.20:
        warnings.append(
            f"Calibration {label} points are clustered horizontally. "
            "Spread points across the full width of the visible pitch."
        )
    if y_range < full_range * 0.20:
        warnings.append(
            f"Calibration {label} points are clustered vertically. "
            "Spread points across the full height of the visible pitch."
        )


def _check_pitch_distribution(pitch_points, court_width, court_length, warnings):
    """Warn if pitch-side points don't span enough of the field."""
    xs = [p[0] for p in pitch_points]
    ys = [p[1] for p in pitch_points]
    x_span = (max(xs) - min(xs)) / max(court_length, 1)
    y_span = (max(ys) - min(ys)) / max(court_width, 1)

    if x_span < 0.15:
        warnings.append(
            "Selected pitch landmarks cover very little of the field length. "
            "Add points from penalty-box corners or far touchline intersections."
        )
    if y_span < 0.15:
        warnings.append(
            "Selected pitch landmarks cover very little of the field width. "
            "Add points from different sides of the pitch."
        )


def _fallback_result(reason):
    return {
        "quality": "invalid",
        "avg_error": None,
        "max_error": None,
        "per_point": [],
        "inlier_count": 0,
        "outlier_count": 0,
        "warnings": [reason],
        "homography": None,
        "condition_number": None,
    }
