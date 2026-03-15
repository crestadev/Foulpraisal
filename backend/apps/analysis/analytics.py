"""
Analytics normalization layer.

Transforms raw AI pipeline summary data into clean, predictable
structures for the frontend. All messy data handling lives here,
not in serializers or React components.
"""


def build_analytics(raw: dict, job) -> dict:
    """
    Accept raw result_json and the AnalysisJob instance.
    Return a normalized analytics dict the frontend can render directly.
    """
    players_raw = raw.get("players") or {}
    frame_count = raw.get("frame_count", 0)
    has_movement_data = bool(raw.get("has_movement_data", False))

    # Support both new "ball_control" key and legacy "possession" key
    bc_raw = raw.get("ball_control") or raw.get("possession") or {}

    # ── Normalize players into a flat list ──────────────────────────
    players = []
    for pid, p in players_raw.items():
        players.append({
            "id": str(pid),
            "team": _safe_int(p.get("team"), 0),
            "total_distance": _safe_float(p.get("total_distance"), 0),
            "avg_speed": _safe_float(p.get("avg_speed"), 0),
            "max_speed": _safe_float(p.get("max_speed"), 0),
            "sprints": _safe_int(p.get("sprints"), 0),
        })

    team1 = [p for p in players if p["team"] == 1]
    team2 = [p for p in players if p["team"] == 2]

    # ── Ball control (3-state) ──────────────────────────────────────
    ball_control = {
        "team_1": _safe_float(bc_raw.get("team_1"), 0),
        "team_2": _safe_float(bc_raw.get("team_2"), 0),
        "unknown": _safe_float(bc_raw.get("unknown"), 0),
    }

    # ── Summary cards ───────────────────────────────────────────────
    duration_sec = None
    if frame_count and frame_count > 0:
        duration_sec = round(frame_count / 24, 1)

    analysis_duration_sec = None
    if job.started_at and job.completed_at:
        delta = job.completed_at - job.started_at
        analysis_duration_sec = round(delta.total_seconds(), 1)

    summary = {
        "total_players": len(players),
        "team_1_count": len(team1),
        "team_2_count": len(team2),
        "frame_count": frame_count,
        "duration_sec": duration_sec,
        "analysis_duration_sec": analysis_duration_sec,
    }

    # ── Team comparison ─────────────────────────────────────────────
    team_comparison = {
        "team_1": _team_aggregates(team1, ball_control["team_1"], has_movement_data),
        "team_2": _team_aggregates(team2, ball_control["team_2"], has_movement_data),
    }

    # ── Leaderboards (only meaningful when movement data exists) ────
    leaderboards = None
    if has_movement_data:
        by_distance = sorted(players, key=lambda p: p["total_distance"], reverse=True)[:5]
        by_speed = sorted(players, key=lambda p: p["max_speed"], reverse=True)[:5]
        by_sprints = sorted(players, key=lambda p: p["sprints"], reverse=True)[:5]

        leaderboards = {
            "top_distance": [
                {"id": p["id"], "team": p["team"], "value": p["total_distance"]}
                for p in by_distance if p["total_distance"] > 0
            ],
            "top_speed": [
                {"id": p["id"], "team": p["team"], "value": p["max_speed"]}
                for p in by_speed if p["max_speed"] > 0
            ],
            "top_sprints": [
                {"id": p["id"], "team": p["team"], "value": p["sprints"]}
                for p in by_sprints if p["sprints"] > 0
            ],
        }

    # ── Pitch positions (for top-down map) ────────────────────────────
    pitch_positions = raw.get("pitch_positions")

    # ── Trajectories (per-player trails) ──────────────────────────────
    trajectories = raw.get("trajectories")

    # ── Team heatmaps (2D density grids) ──────────────────────────────
    team_heatmaps = raw.get("team_heatmaps")

    # ── Calibration status & pitch dimensions ────────────────────────
    calibration_status = "not_calibrated"
    pitch_dimensions = None
    calibration_warnings = []
    calibration_point_count = 0
    calibration_quality = None
    calibration_avg_error = None
    calibration_max_error = None
    try:
        cal = job.match.pitch_calibration
        if cal.is_valid:
            calibration_status = "calibrated"
            pitch_dimensions = {
                "width": cal.court_width,
                "length": cal.court_length,
            }
            pts = cal.image_points or []
            calibration_point_count = len(pts)

            # Use stored quality metrics if available
            calibration_quality = cal.quality or None
            calibration_avg_error = cal.avg_error
            calibration_max_error = cal.max_error

            # Pull warnings from stored assessment
            if cal.quality_details and isinstance(cal.quality_details, dict):
                stored_warnings = cal.quality_details.get("warnings", [])
                calibration_warnings.extend(stored_warnings)
            else:
                # Fallback: basic warnings if quality not yet computed
                if calibration_point_count < 6:
                    calibration_warnings.append(
                        f"Calibration uses only {calibration_point_count} points; "
                        "more points may improve projection accuracy."
                    )
                if calibration_point_count >= 4:
                    _check_point_distribution(pts, calibration_warnings)

            # Gate movement data on quality
            if calibration_quality == "weak":
                calibration_warnings.append(
                    "Calibration quality is weak — speed/distance data may be inaccurate."
                )
        else:
            calibration_status = "invalid"
            calibration_warnings.append("Calibration is marked invalid.")
            if cal.quality_details and isinstance(cal.quality_details, dict):
                stored_warnings = cal.quality_details.get("warnings", [])
                calibration_warnings.extend(stored_warnings)
    except Exception:
        pass

    # Projection quality warnings from diagnostics
    if pitch_positions and isinstance(pitch_positions, list):
        _check_projection_quality(pitch_positions, calibration_warnings)

    return {
        "summary": summary,
        "ball_control": ball_control,
        "has_movement_data": has_movement_data,
        "team_comparison": team_comparison,
        "players": players,
        "leaderboards": leaderboards,
        "pitch_positions": pitch_positions,
        "trajectories": trajectories,
        "team_heatmaps": team_heatmaps,
        "calibration_status": calibration_status,
        "pitch_dimensions": pitch_dimensions,
        "calibration_warnings": calibration_warnings if calibration_warnings else None,
        "calibration_point_count": calibration_point_count,
        "calibration_quality": calibration_quality,
        "calibration_avg_error": calibration_avg_error,
        "calibration_max_error": calibration_max_error,
    }


def _team_aggregates(team_players: list, ball_control_pct: float, has_movement: bool) -> dict:
    """Compute aggregate stats for one team's player list."""
    base = {
        "player_count": len(team_players),
        "ball_control": ball_control_pct,
    }
    if not has_movement or not team_players:
        return base

    total_dist = sum(p["total_distance"] for p in team_players)
    avg_speed_vals = [p["avg_speed"] for p in team_players if p["avg_speed"] > 0]
    avg_speed = round(sum(avg_speed_vals) / len(avg_speed_vals), 1) if avg_speed_vals else 0
    total_sprints = sum(p["sprints"] for p in team_players)

    base.update({
        "avg_speed": avg_speed,
        "total_distance": round(total_dist, 1),
        "total_sprints": total_sprints,
    })
    return base


def _safe_float(val, default=0.0):
    try:
        return round(float(val), 1) if val is not None else default
    except (TypeError, ValueError):
        return default


def _safe_int(val, default=0):
    try:
        return int(val) if val is not None else default
    except (TypeError, ValueError):
        return default


def _check_point_distribution(image_points, warnings):
    """Warn if calibration points are clustered on one side of the image."""
    try:
        xs = [p[0] for p in image_points]
        ys = [p[1] for p in image_points]
        x_range = max(xs) - min(xs)
        y_range = max(ys) - min(ys)
        # If points span less than 20% of max range in either axis, they're clustered
        max_range = max(x_range, y_range, 1)
        if x_range < max_range * 0.2:
            warnings.append(
                "Calibration points appear concentrated horizontally. "
                "Spread points across the width of the visible pitch."
            )
        if y_range < max_range * 0.2:
            warnings.append(
                "Calibration points appear concentrated vertically. "
                "Spread points across the height of the visible pitch."
            )
    except (TypeError, IndexError, ValueError):
        pass


def _check_projection_quality(pitch_positions, warnings):
    """Warn if a large share of tracked players fail to project."""
    total_tracked = 0
    total_projected = 0
    total_rejected_quad = 0
    total_rejected_oob = 0

    for snap in pitch_positions:
        diag = snap.get("diag")
        if not diag:
            continue
        total_tracked += diag.get("total_tracked", 0)
        total_projected += diag.get("projected_ok", 0)
        total_rejected_quad += diag.get("rejected_outside_quad", 0)
        total_rejected_oob += diag.get("rejected_out_of_bounds", 0)

    if total_tracked == 0:
        return

    proj_rate = total_projected / total_tracked
    if proj_rate < 0.3:
        warnings.append(
            f"Only {round(proj_rate * 100)}% of tracked players project onto the pitch. "
            "The calibration region may be too small or inaccurate. Recalibration recommended."
        )
    elif proj_rate < 0.6:
        warnings.append(
            f"About {round(proj_rate * 100)}% of tracked players project onto the pitch. "
            "Consider recalibrating with points covering more of the visible field."
        )

    if total_rejected_oob > total_tracked * 0.1:
        warnings.append(
            "Many projected players fall outside pitch bounds. "
            "This suggests calibration inaccuracy."
        )
