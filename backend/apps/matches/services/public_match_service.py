"""
Public match query service — centralized public-safe match querysets.

All public match access MUST use the helpers below so that the visibility +
archive filter is defined in exactly one place.
"""
from django.db.models import Q
from django.utils import timezone

from apps.matches.models import Match, MatchTeamAssignment


# ── base queryset ─────────────────────────────────────────────────────

def public_match_qs():
    """Return the base queryset for public matches (visibility=public, not archived)."""
    return (
        Match.objects
        .filter(visibility=Match.Visibility.PUBLIC, is_archived=False)
        .select_related("organization", "live_session")
        .prefetch_related("team_assignments__team", "events")
    )


# ── categorised queries ──────────────────────────────────────────────

def live_matches():
    """Public matches that are currently live."""
    return public_match_qs().filter(status=Match.Status.LIVE).order_by("-updated_at")


def completed_matches(*, team_id=None, date_from=None, date_to=None):
    """Public matches with completed status, optionally filtered."""
    qs = public_match_qs().filter(status=Match.Status.COMPLETED).order_by("-updated_at")
    if team_id:
        qs = qs.filter(team_assignments__team_id=team_id)
    if date_from:
        qs = qs.filter(updated_at__date__gte=date_from)
    if date_to:
        qs = qs.filter(updated_at__date__lte=date_to)
    return qs


def upcoming_fixtures(*, team_id=None):
    """Public matches with a future scheduled kickoff (draft, scheduled, or uploaded)."""
    qs = public_match_qs().filter(
        scheduled_kickoff__isnull=False,
        scheduled_kickoff__gte=timezone.now(),
        status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED, Match.Status.UPLOADED],
    ).order_by("scheduled_kickoff")
    if team_id:
        qs = qs.filter(team_assignments__team_id=team_id)
    return qs


def all_public_matches(*, search=None, status=None, team_id=None):
    """Full public match list with optional filters."""
    qs = public_match_qs().order_by("-created_at")
    if search:
        qs = qs.filter(
            Q(title__icontains=search) | Q(description__icontains=search) |
            Q(team_assignments__team__name__icontains=search)
        ).distinct()
    if status:
        qs = qs.filter(status=status)
    if team_id:
        qs = qs.filter(team_assignments__team_id=team_id)
    return qs


def search_matches(q):
    """Search public matches by title, description, or team name (min 2 chars)."""
    if not q or len(q) < 2:
        return Match.objects.none()
    return public_match_qs().filter(
        Q(title__icontains=q) | Q(description__icontains=q) |
        Q(team_assignments__team__name__icontains=q)
    ).distinct().order_by("-updated_at")[:20]


# ── aggregations ─────────────────────────────────────────────────────

def home_aggregation():
    """
    Return the data blocks needed for the public home page:
    live (6), results (6), upcoming (6), counts.
    """
    base = public_match_qs()
    return {
        "live": base.filter(status=Match.Status.LIVE).order_by("-updated_at")[:6],
        "results": base.filter(status=Match.Status.COMPLETED).order_by("-updated_at")[:6],
        "upcoming": base.filter(
            scheduled_kickoff__isnull=False,
            scheduled_kickoff__gte=timezone.now(),
            status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED, Match.Status.UPLOADED],
        ).order_by("scheduled_kickoff")[:6],
        "counts": {
            "live": base.filter(status=Match.Status.LIVE).count(),
            "total_matches": base.count(),
        },
    }


def public_team_ids():
    """Return distinct team IDs that appear in at least one public match."""
    return (
        MatchTeamAssignment.objects
        .filter(
            match__visibility=Match.Visibility.PUBLIC,
            match__is_archived=False,
            team__isnull=False,
        )
        .values_list("team_id", flat=True)
        .distinct()
    )
