"""
Public match detail service — assembles public-safe data for a single match.

All public match detail queries MUST go through this module so the
public-safe / private separation is enforced in exactly one place.

The public page reads from confirmed match events ONLY —
no separate live counters or upload-only logic.
"""
from apps.matches.models import Match, MatchEvent, MatchTeamAssignment
from apps.matches.services.match_event_service import (
    list_confirmed_public_events,
    compute_public_stats,
)


# ── Event formatting ──────────────────────────────────────────────────

EVENT_ICON_MAP = {
    "kickoff_first_half": "🏁",
    "kick_off": "🏁",
    "goal": "⚽",
    "yellow_card": "🟨",
    "red_card": "🟥",
    "substitution": "🔄",
    "half_time": "⏸️",
    "kickoff_second_half": "🏁",
    "full_time": "🏆",
    "foul_review": "⚠️",
}


def format_minute(event):
    """Format event minute for public display."""
    if event.match_minute is not None:
        return f"{event.match_minute}'"
    if event.offset_seconds is not None:
        return f"{int(event.offset_seconds / 60)}'"
    return ""


def format_event_label(event):
    """Generate a human-readable label for a public timeline event."""
    etype = event.event_type
    player = event.primary_player_name
    secondary = event.secondary_player_name
    team_name = event.team.name if event.team_id else ""

    labels = {
        "kickoff_first_half": "Kick Off",
        "kick_off": "Kick Off",
        "half_time": "Half Time",
        "kickoff_second_half": "Second Half Kick Off",
        "full_time": "Full Time",
        "goal": f"Goal — {player}" if player else "Goal",
        "yellow_card": f"Yellow Card — {player}" if player else "Yellow Card",
        "red_card": f"Red Card — {player}" if player else "Red Card",
        "substitution": (
            f"Substitution: {player} ➜ {secondary}"
            if player and secondary
            else f"Substitution — {player or team_name or 'Unknown'}"
        ),
        "foul_review": f"Foul — {player}" if player else "Foul",
    }
    return labels.get(etype, etype.replace("_", " ").title())


def format_public_event(event):
    """Serialize a confirmed event for the public timeline."""
    return {
        "id": event.id,
        "event_type": event.event_type,
        "minute": format_minute(event),
        "match_minute": event.match_minute,
        "offset_seconds": event.offset_seconds,
        "label": format_event_label(event),
        "team_name": event.team.name if event.team_id else "",
        "team_id": event.team_id,
        "primary_player_name": event.primary_player_name,
        "secondary_player_name": event.secondary_player_name,
    }


# ── Team assembly ─────────────────────────────────────────────────────


def get_public_teams(match):
    """Return structured team data for a public match."""
    assignments = (
        MatchTeamAssignment.objects
        .filter(match=match)
        .select_related("team")
        .order_by("slot")
    )
    teams = {}
    for a in assignments:
        t = a.team
        teams[a.slot] = {
            "id": t.id,
            "name": t.name,
            "short_name": t.short_name,
            "color": t.color,
            "logo_url": t.logo.url if t.logo and t.logo.name else None,
        }
    return teams


# ── AI analysis availability for public pages ────────────────────────


def _build_ai_analysis(match, request=None):
    """Build the public AI analysis payload.

    Returns None if no completed analysis exists.
    Otherwise returns a dict with available modules.
    """
    from apps.analysis.models import AnalysisJob, FoulReviewJob

    # Latest completed analysis job
    job = (
        match.analysis_jobs
        .filter(status=AnalysisJob.Status.COMPLETED)
        .order_by("-completed_at")
        .first()
    )
    if not job:
        return None

    modules = []
    result = job.result_json or {}

    # Build track_id → {name, jersey_number} lookup from PlayerLabel + MatchPlayerAssignment
    from apps.matches.models import PlayerLabel, MatchPlayerAssignment
    _label_map = {}
    for lbl in match.player_labels.all():
        _label_map[str(lbl.track_id)] = {"name": lbl.name, "jersey_number": lbl.jersey_number}
    for pa in match.player_assignments.select_related("roster_player").all():
        tid = str(pa.track_id)
        if tid not in _label_map:
            _label_map[tid] = {"name": pa.roster_player.name, "jersey_number": pa.roster_player.jersey_number}

    # Annotated video (respect ai_annotated_video_is_public flag)
    if match.ai_annotated_video_is_public and job.result_video and job.result_video.name:
        video_url = job.result_video.url
        poster_url = job.result_video_poster.url if job.result_video_poster and job.result_video_poster.name else None
        if request:
            video_url = request.build_absolute_uri(video_url)
            if poster_url:
                poster_url = request.build_absolute_uri(poster_url)
        modules.append({
            "key": "annotated_video",
            "label": "Annotated Video",
            "video_url": video_url,
            "poster_url": poster_url,
        })

    # Player tracking (respect ai_stats_is_public flag)
    if match.ai_stats_is_public:
        players_raw = result.get("players") or {}
        if players_raw:
            players = []
            for pid, p in players_raw.items():
                label = _label_map.get(str(pid), {})
                players.append({
                    "id": str(pid),
                    "name": label.get("name") or "",
                    "jersey_number": label.get("jersey_number") or "",
                    "team": p.get("team", 0),
                    "total_distance": round(p.get("total_distance", 0) or 0, 1),
                    "avg_speed": round(p.get("avg_speed", 0) or 0, 1),
                    "max_speed": round(p.get("max_speed", 0) or 0, 1),
                    "sprints": p.get("sprints", 0) or 0,
                })
            if players:
                modules.append({
                    "key": "players",
                    "label": "Player Stats",
                    "players": players,
                    "has_movement_data": bool(result.get("has_movement_data")),
                })

        # Ball control / possession
        bc = result.get("ball_control") or result.get("possession")
        if bc:
            modules.append({
                "key": "ball_control",
                "label": "Ball Control",
                "team_1": round((bc.get("team_1") or 0), 1),
                "team_2": round((bc.get("team_2") or 0), 1),
            })

        # Team heatmaps (2D density grids)
        hm = result.get("team_heatmaps")
        if hm and hm.get("team_1") and hm.get("team_2"):
            modules.append({
                "key": "team_heatmaps",
                "label": "Team Heatmaps",
                "cell_size": hm.get("cell_size", 2.0),
                "grid_rows": hm.get("grid_rows", 0),
                "grid_cols": hm.get("grid_cols", 0),
                "team_1": hm["team_1"],
                "team_2": hm["team_2"],
            })

        # Player trajectories (movement trails on pitch)
        traj_raw = result.get("trajectories")
        if traj_raw and traj_raw.get("players"):
            MAX_POINTS = 50
            traj_players = {}
            for pid, pdata in traj_raw["players"].items():
                pts = pdata.get("points") or []
                # Sample down to MAX_POINTS if too many
                if len(pts) > MAX_POINTS:
                    step = max(1, len(pts) // MAX_POINTS)
                    pts = pts[::step][:MAX_POINTS]
                if pts:
                    traj_label = _label_map.get(str(pid), {})
                    traj_players[str(pid)] = {
                        "team": pdata.get("team", 0),
                        "name": traj_label.get("name") or "",
                        "jersey_number": traj_label.get("jersey_number") or "",
                        "points": [{"x": round(p["x"], 1), "y": round(p["y"], 1)} for p in pts],
                    }
            if traj_players:
                modules.append({
                    "key": "trajectories",
                    "label": "Player Trajectories",
                    "players": traj_players,
                })

        # Team summary (aggregate stats per team)
        if players_raw:
            team_stats = {1: {"distance": 0, "speeds": [], "sprints": 0, "count": 0},
                          2: {"distance": 0, "speeds": [], "sprints": 0, "count": 0}}
            top_speed_player = {"id": None, "team": 0, "max_speed": 0}
            for pid, p in players_raw.items():
                t = p.get("team", 0)
                if t not in (1, 2):
                    continue
                team_stats[t]["distance"] += (p.get("total_distance") or 0)
                team_stats[t]["sprints"] += (p.get("sprints") or 0)
                team_stats[t]["count"] += 1
                spd = p.get("avg_speed") or 0
                if spd > 0:
                    team_stats[t]["speeds"].append(spd)
                mx = p.get("max_speed") or 0
                if mx > top_speed_player["max_speed"]:
                    tsp_label = _label_map.get(str(pid), {})
                    top_speed_player = {
                        "id": str(pid),
                        "name": tsp_label.get("name") or "",
                        "jersey_number": tsp_label.get("jersey_number") or "",
                        "team": t,
                        "max_speed": round(mx, 1),
                    }
            modules.append({
                "key": "team_summary",
                "label": "Team Comparison",
                "team_1": {
                    "total_distance": round(team_stats[1]["distance"], 1),
                    "avg_speed": round(sum(team_stats[1]["speeds"]) / max(len(team_stats[1]["speeds"]), 1), 1),
                    "total_sprints": team_stats[1]["sprints"],
                    "player_count": team_stats[1]["count"],
                },
                "team_2": {
                    "total_distance": round(team_stats[2]["distance"], 1),
                    "avg_speed": round(sum(team_stats[2]["speeds"]) / max(len(team_stats[2]["speeds"]), 1), 1),
                    "total_sprints": team_stats[2]["sprints"],
                    "player_count": team_stats[2]["count"],
                },
                "top_speed_player": top_speed_player if top_speed_player["id"] else None,
            })

        # Foul review
        foul_job = (
            match.foul_reviews
            .filter(status=FoulReviewJob.Status.COMPLETED)
            .order_by("-completed_at")
            .first()
        )
        if foul_job:
            confirmed = match.foul_candidates.filter(
                foul_review_job=foul_job,
                review_status="confirmed_foul",
            ).count()
            total = match.foul_candidates.filter(foul_review_job=foul_job).count()
            modules.append({
                "key": "foul_review",
                "label": "Foul Review",
                "total_candidates": total,
                "confirmed_fouls": confirmed,
            })

    if not modules:
        return None

    return {
        "completed_at": job.completed_at.isoformat() if job.completed_at else None,
        "modules": modules,
    }


# ── Full public match detail assembly ─────────────────────────────────


def assemble_public_match_detail(match, request=None):
    """Assemble the full public-safe match detail payload.

    Both live-mode and upload-mode matches use the SAME pipeline:
    1. Confirmed match events → public timeline
    2. Confirmed match events → summary stat cards
    3. Team data from assignments
    4. Video if video_is_public
    5. Match metadata
    """
    from apps.matches.services.match_lifecycle_service import public_label

    teams = get_public_teams(match)
    home = teams.get(1, {})
    away = teams.get(2, {})

    # Build absolute logo URLs
    if request:
        for team_data in [home, away]:
            if team_data.get("logo_url"):
                team_data["logo_url"] = request.build_absolute_uri(team_data["logo_url"])

    # Confirmed events → timeline
    confirmed_events = list_confirmed_public_events(match)
    timeline = [format_public_event(e) for e in confirmed_events]

    # Event-derived stats (THE source of truth for public stat cards)
    stats = compute_public_stats(match)

    # Video
    video_url = None
    if match.video_is_public and match.video and match.video.name:
        video_url = match.video.url
        if request:
            video_url = request.build_absolute_uri(video_url)

    # Is live?
    is_live = False
    live_started_at = None
    if match.status == Match.Status.LIVE:
        session = getattr(match, "live_session", None)
        if session and session.status in ("running", "stream_ready"):
            is_live = True
            live_started_at = session.started_at

    # ── Live timing: derive current period + kickoff timestamps ──
    live_period = None
    kickoff_1h_at = None
    kickoff_2h_at = None
    half_time_at = None
    if is_live:
        from apps.matches.models import MatchEvent
        timing_events = (
            MatchEvent.objects
            .filter(match=match, status="confirmed",
                    event_type__in=["kick_off", "kickoff_first_half", "kickoff_second_half", "half_time", "full_time"])
            .order_by("event_timestamp")
        )
        markers = {e.event_type: e.event_timestamp for e in timing_events}

        kickoff_1h_at = markers.get("kickoff_first_half") or markers.get("kick_off")
        kickoff_2h_at = markers.get("kickoff_second_half")
        half_time_at = markers.get("half_time")
        full_time_at = markers.get("full_time")

        if full_time_at:
            live_period = "full_time"
        elif kickoff_2h_at:
            live_period = "second_half"
        elif half_time_at:
            live_period = "half_time"
        elif kickoff_1h_at:
            live_period = "first_half"

    # ── AI analysis availability ──────────────────────────────────
    ai_analysis = _build_ai_analysis(match, request)

    return {
        "id": match.id,
        "title": match.title,
        "description": match.description,
        "status": match.status,
        "workflow_state": match.workflow_state,
        "public_label": public_label(match.status, workflow_state=match.workflow_state),
        "source_type": match.source_type,
        "competition": match.competition,
        "stage": match.stage,
        "venue": match.venue,
        "scheduled_kickoff": match.scheduled_kickoff,
        "cancelled_at": match.cancelled_at,
        "organization_name": match.organization.name if match.organization else "",
        "created_at": match.created_at,
        "updated_at": match.updated_at,

        # Teams
        "home_team": home if home else {"name": match.team_1_name or "Home"},
        "away_team": away if away else {"name": match.team_2_name or "Away"},

        # Event-derived stats (unified for both live + upload)
        "stats": stats,
        "goals_home": stats["goals"]["home"],
        "goals_away": stats["goals"]["away"],

        # Timeline from confirmed events
        "timeline": timeline,

        # Video
        "video_url": video_url,

        # Live
        "is_live": is_live,
        "live_period": live_period,
        "live_started_at": live_started_at.isoformat() if live_started_at else None,
        "kickoff_1h_at": kickoff_1h_at.isoformat() if kickoff_1h_at else None,
        "kickoff_2h_at": kickoff_2h_at.isoformat() if kickoff_2h_at else None,
        "half_time_at": half_time_at.isoformat() if half_time_at else None,

        # AI analysis (None when not available)
        "ai_analysis": ai_analysis,
    }
