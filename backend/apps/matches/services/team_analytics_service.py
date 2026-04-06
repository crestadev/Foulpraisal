"""
Team analytics computation service.

Extracted from views to keep view layer thin.
Computes match history, form, and aggregated stats for teams.
"""
from collections import defaultdict

from apps.live_mode.models import LiveMatchEvent
from apps.matches.models import MatchTeamAssignment


def compute_team_analytics(team):
    """Compute analytics for a single team. Uses bulk helper internally."""
    result = compute_bulk_team_analytics([team])
    return result.get(team.pk, {})


def compute_bulk_team_analytics(teams):
    """
    Compute analytics for multiple teams using bulk queries.
    Returns {team_id: analytics_dict, ...}.
    Eliminates N+1 by pre-fetching all assignments, opponents, and events.
    """
    team_ids = [t.pk for t in teams]
    team_map = {t.pk: t for t in teams}

    # 1. Fetch all assignments for these teams in one query
    all_assignments = list(
        MatchTeamAssignment.objects
        .filter(team_id__in=team_ids)
        .select_related("match", "team")
    )

    # 2. Get all match IDs, then fetch ALL assignments for those matches (for opponents)
    match_ids = list({a.match_id for a in all_assignments})
    all_match_assignments = list(
        MatchTeamAssignment.objects
        .filter(match_id__in=match_ids)
        .select_related("team", "match")
    ) if match_ids else []

    # Build opponent lookup
    match_assign_groups = defaultdict(list)
    for ma in all_match_assignments:
        match_assign_groups[ma.match_id].append(ma)

    # 3. Get all live sessions for these matches
    live_session_map = {}
    for a in all_assignments:
        m = a.match
        ls = getattr(m, "live_session_obj", None) or (
            m.live_session if getattr(m, "live_session_id", None) else None
        )
        if ls:
            live_session_map[m.pk] = ls

    # 4. Bulk-fetch all live events for all relevant sessions
    session_ids = [ls.pk for ls in live_session_map.values()]
    all_events = list(
        LiveMatchEvent.objects
        .filter(live_session_id__in=session_ids)
        .values("live_session_id", "team_id", "event_type")
    ) if session_ids else []

    # Build event aggregates
    event_counts = defaultdict(lambda: defaultdict(int))
    event_types_per_session = defaultdict(set)
    for ev in all_events:
        sid = ev["live_session_id"]
        key = (ev["team_id"], ev["event_type"])
        event_counts[sid][key] += 1
        event_types_per_session[sid].add(ev["event_type"])

    # 5. Build entries per team
    team_entries = defaultdict(list)
    for a in all_assignments:
        m = a.match
        tid = a.team_id

        opponent_name = "Unknown"
        for other in match_assign_groups.get(m.pk, []):
            if other.team_id != tid:
                opponent_name = other.team.name
                break
        else:
            opponent_name = (
                m.team_2_name if a.slot == 1 else m.team_1_name
            ) or "Unknown"

        entry = {
            "match_id": m.pk,
            "live_session_id": None,
            "title": m.title or f"vs {opponent_name}",
            "opponent": opponent_name,
            "date": m.created_at.isoformat(),
            "role": "home" if a.slot == 1 else "away",
            "source_type": m.source_type or "upload",
            "status": m.status,
            "goals_scored": 0,
            "goals_conceded": 0,
            "yellow_cards": 0,
            "red_cards": 0,
            "result": None,
            "has_events": False,
        }

        ls = live_session_map.get(m.pk)
        if ls:
            sid = ls.pk
            counts = event_counts.get(sid, {})
            types = event_types_per_session.get(sid, set())

            team_goals = counts.get((tid, "goal"), 0)
            total_goals = sum(v for (t, et), v in counts.items() if et == "goal")
            opp_goals = total_goals - team_goals
            team_yc = counts.get((tid, "yellow_card"), 0)
            team_rc = counts.get((tid, "red_card"), 0)
            has_ft = "full_time" in types
            has_events = len(counts) > 0

            entry["live_session_id"] = sid
            entry["goals_scored"] = team_goals
            entry["goals_conceded"] = opp_goals
            entry["yellow_cards"] = team_yc
            entry["red_cards"] = team_rc
            entry["has_events"] = has_events

            if has_ft and has_events:
                if team_goals > opp_goals:
                    entry["result"] = "W"
                elif team_goals < opp_goals:
                    entry["result"] = "L"
                else:
                    entry["result"] = "D"

        team_entries[tid].append(entry)

    # 6. Aggregate per team
    result = {}
    for tid in team_ids:
        entries = sorted(team_entries.get(tid, []), key=lambda e: e["date"], reverse=True)
        upload_count = sum(1 for e in entries if e["source_type"] == "upload")
        live_count = sum(1 for e in entries if e["source_type"] == "live")
        totals = {
            "played": 0, "wins": 0, "draws": 0, "losses": 0,
            "goals_scored": 0, "goals_conceded": 0,
            "yellow_cards": 0, "red_cards": 0,
            "upload_count": upload_count,
            "live_count": live_count,
        }
        form = []
        form_detail = []
        for e in entries:
            totals["played"] += 1
            totals["goals_scored"] += e["goals_scored"]
            totals["goals_conceded"] += e["goals_conceded"]
            totals["yellow_cards"] += e["yellow_cards"]
            totals["red_cards"] += e["red_cards"]
            if e["result"] == "W":
                totals["wins"] += 1
            elif e["result"] == "L":
                totals["losses"] += 1
            elif e["result"] == "D":
                totals["draws"] += 1
            if e["result"] and len(form) < 5:
                form.append(e["result"])
                form_detail.append({
                    "result": e["result"],
                    "opponent": e["opponent"],
                    "goals_scored": e["goals_scored"],
                    "goals_conceded": e["goals_conceded"],
                    "match_id": e.get("match_id"),
                    "live_session_id": e.get("live_session_id"),
                    "source_type": e["source_type"],
                })
        played = totals["played"] or 1
        avg_cards = round((totals["yellow_cards"] + totals["red_cards"]) / played, 1)
        t = team_map[tid]
        result[tid] = {
            "team_id": t.pk,
            "team_name": t.name,
            "overview": totals,
            "form": form,
            "form_detail": form_detail,
            "avg_cards_per_match": avg_cards,
            "matches": entries,
        }

    return result


def build_opponent_map(team_ids):
    """Build a dict {team_id: [opponent_name, ...]} from real match data."""
    match_ids = (
        MatchTeamAssignment.objects
        .filter(team_id__in=team_ids)
        .values_list("match_id", flat=True)
        .distinct()
    )
    all_assignments = (
        MatchTeamAssignment.objects
        .filter(match_id__in=match_ids)
        .select_related("team", "match")
        .order_by("-match__created_at")
    )

    match_groups = defaultdict(list)
    for a in all_assignments:
        match_groups[a.match_id].append(a)

    opponent_map = defaultdict(list)
    team_id_set = set(team_ids)
    for _mid, group in match_groups.items():
        for a in group:
            if a.team_id not in team_id_set:
                continue
            for other in group:
                if other.team_id != a.team_id:
                    if other.team.name not in opponent_map[a.team_id]:
                        opponent_map[a.team_id].append(other.team.name)

    return {tid: names[:5] for tid, names in opponent_map.items()}
