"""
Public team query service — centralized public-safe team querysets.

Only teams that appear in at least one public match are surfaced.
"""
from collections import Counter

from django.db.models import Q

from apps.matches.models import Team, MatchTeamAssignment, Match
from apps.matches.services.public_match_service import public_match_qs, public_team_ids


def listed_teams(*, org_slug=None, search=None):
    """Return teams that have at least one public match, optionally filtered."""
    qs = Team.objects.filter(id__in=public_team_ids(org_slug)).order_by("name")
    if search:
        qs = qs.filter(Q(name__icontains=search) | Q(short_name__icontains=search))
    return qs


def featured_teams(limit=8, org_slug=None):
    """Return teams ranked by number of public match appearances."""
    base_filter = dict(
        match__visibility=Match.Visibility.PUBLIC,
        match__is_archived=False,
        team__isnull=False,
    )
    if org_slug:
        base_filter["match__organization__slug"] = org_slug
    raw_ids = (
        MatchTeamAssignment.objects
        .filter(**base_filter)
        .values_list("team_id", flat=True)
    )
    top_ids = [tid for tid, _ in Counter(raw_ids).most_common(limit)]
    return Team.objects.filter(id__in=top_ids)


def search_teams(q, org_slug=None):
    """Search public-visible teams by name or short_name (min 2 chars)."""
    if not q or len(q) < 2:
        return Team.objects.none()
    return listed_teams(org_slug=org_slug, search=q)[:20]


def team_public_matches(team, org_slug=None):
    """Return all public matches for *team*, newest first."""
    base_filter = dict(
        team=team,
        match__visibility=Match.Visibility.PUBLIC,
        match__is_archived=False,
    )
    if org_slug:
        base_filter["match__organization__slug"] = org_slug
    match_ids = MatchTeamAssignment.objects.filter(
        **base_filter
    ).values_list("match_id", flat=True)
    return public_match_qs(org_slug).filter(id__in=match_ids).order_by("-created_at")


def team_stats(team, matches_qs=None):
    """
    Compute W/D/L, GF/GA, cards from completed public matches for *team*.

    Returns (stats_dict, form_list).
    """
    if matches_qs is None:
        matches_qs = team_public_matches(team)

    completed = matches_qs.filter(status=Match.Status.COMPLETED)
    wins = draws = losses = gf = ga = yc = rc = 0

    for m in completed:
        is_slot1 = m.team_assignments.filter(slot=1, team=team).exists()
        g_for = (m.goals_home if is_slot1 else m.goals_away) or 0
        g_against = (m.goals_away if is_slot1 else m.goals_home) or 0
        gf += g_for
        ga += g_against
        yc += (m.yellow_cards_home if is_slot1 else m.yellow_cards_away) or 0
        rc += (m.red_cards_home if is_slot1 else m.red_cards_away) or 0
        if g_for > g_against:
            wins += 1
        elif g_for < g_against:
            losses += 1
        else:
            draws += 1

    # Recent form (last 5 completed)
    form = []
    for m in completed[:5]:
        is_slot1 = m.team_assignments.filter(slot=1, team=team).exists()
        g_for = (m.goals_home if is_slot1 else m.goals_away) or 0
        g_against = (m.goals_away if is_slot1 else m.goals_home) or 0
        if g_for > g_against:
            form.append("W")
        elif g_for < g_against:
            form.append("L")
        else:
            form.append("D")

    stats = {
        "total_matches": matches_qs.count(),
        "wins": wins, "draws": draws, "losses": losses,
        "goals_for": gf, "goals_against": ga,
        "yellow_cards": yc, "red_cards": rc,
    }
    return stats, form


def is_public_team(team_id):
    """Return True if the team has at least one public match."""
    return MatchTeamAssignment.objects.filter(
        team_id=team_id,
        match__visibility=Match.Visibility.PUBLIC,
        match__is_archived=False,
    ).exists()
