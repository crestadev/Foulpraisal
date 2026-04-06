"""
Public match query service — centralized public-safe match querysets.

All public match access MUST use the helpers below so that the visibility +
archive filter is defined in exactly one place.
"""
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from apps.matches.models import Match, MatchTeamAssignment

# How long a cancelled match stays visible on public listing pages.
CANCELLED_VISIBILITY_WINDOW = timedelta(hours=24)


# ── base queryset ─────────────────────────────────────────────────────

def public_match_qs(org_slug=None):
    """Return the base queryset for public matches (visibility=public, not archived).
    When *org_slug* is given, scope to that organization only.
    Excludes cancelled matches whose visibility window has expired."""
    cutoff = timezone.now() - CANCELLED_VISIBILITY_WINDOW
    qs = (
        Match.objects
        .filter(visibility=Match.Visibility.PUBLIC, is_archived=False)
        .exclude(
            workflow_state=Match.WorkflowState.CANCELLED,
            cancelled_at__lt=cutoff,
        )
        .select_related("organization", "live_session")
        .prefetch_related("team_assignments__team", "events")
    )
    if org_slug:
        qs = qs.filter(organization__slug=org_slug)
    return qs


# ── categorised queries ──────────────────────────────────────────────

def live_matches(org_slug=None):
    """Public matches that are currently live."""
    return public_match_qs(org_slug).filter(status=Match.Status.LIVE).order_by("-updated_at")


def completed_matches(*, org_slug=None, team_id=None, date_from=None, date_to=None):
    """Public matches with completed status, optionally filtered."""
    qs = public_match_qs(org_slug).filter(status=Match.Status.COMPLETED).order_by("-updated_at")
    if team_id:
        qs = qs.filter(team_assignments__team_id=team_id)
    if date_from:
        qs = qs.filter(updated_at__date__gte=date_from)
    if date_to:
        qs = qs.filter(updated_at__date__lte=date_to)
    return qs


def upcoming_fixtures(*, org_slug=None, team_id=None):
    """Public matches with a future scheduled kickoff (draft, scheduled, or uploaded).
    Cancelled matches (still within the visibility window) are sorted to the bottom."""
    from django.db.models import Case, Value, When, IntegerField
    qs = public_match_qs(org_slug).filter(
        scheduled_kickoff__isnull=False,
        scheduled_kickoff__gte=timezone.now(),
        status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED, Match.Status.UPLOADED],
    ).annotate(
        _cancelled_sort=Case(
            When(workflow_state=Match.WorkflowState.CANCELLED, then=Value(1)),
            default=Value(0),
            output_field=IntegerField(),
        ),
    ).order_by("_cancelled_sort", "scheduled_kickoff")
    if team_id:
        qs = qs.filter(team_assignments__team_id=team_id)
    return qs


def all_public_matches(*, org_slug=None, search=None, status=None, team_id=None):
    """Full public match list with optional filters."""
    qs = public_match_qs(org_slug).order_by("-created_at")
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


def search_matches(q, org_slug=None):
    """Search public matches by title, description, or team name (min 2 chars)."""
    if not q or len(q) < 2:
        return Match.objects.none()
    return public_match_qs(org_slug).filter(
        Q(title__icontains=q) | Q(description__icontains=q) |
        Q(team_assignments__team__name__icontains=q)
    ).distinct().order_by("-updated_at")[:20]


# ── aggregations ─────────────────────────────────────────────────────

def home_aggregation(org_slug=None):
    """
    Return the data blocks needed for the public home page:
    live (2), results (2), upcoming (2), counts.
    """
    base = public_match_qs(org_slug)
    return {
        "live": base.filter(status=Match.Status.LIVE).order_by("-updated_at")[:2],
        "results": base.filter(status=Match.Status.COMPLETED).order_by("-updated_at")[:2],
        "upcoming": base.filter(
            scheduled_kickoff__isnull=False,
            scheduled_kickoff__gte=timezone.now(),
            status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED, Match.Status.UPLOADED],
        ).exclude(
            workflow_state=Match.WorkflowState.CANCELLED,
        ).order_by("scheduled_kickoff")[:2],
        "counts": {
            "live": base.filter(status=Match.Status.LIVE).count(),
            "total_matches": base.count(),
        },
    }


def public_team_ids(org_slug=None):
    """Return distinct team IDs that appear in at least one public match."""
    qs = (
        MatchTeamAssignment.objects
        .filter(
            match__visibility=Match.Visibility.PUBLIC,
            match__is_archived=False,
            team__isnull=False,
        )
    )
    if org_slug:
        qs = qs.filter(match__organization__slug=org_slug)
    return qs.values_list("team_id", flat=True).distinct()
