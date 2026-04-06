"""
Match lifecycle service — centralized match status transitions, creation,
and public label mapping.

ALL status changes MUST go through this module so that transition rules
are enforced in exactly one place.
"""
from apps.matches.models import Match


# ── Valid status transitions ──────────────────────────────────────────

VALID_TRANSITIONS = {
    Match.Status.DRAFT:      {Match.Status.SCHEDULED, Match.Status.UPLOADED, Match.Status.LIVE, Match.Status.ARCHIVED},
    Match.Status.SCHEDULED:  {Match.Status.DRAFT, Match.Status.UPLOADED, Match.Status.LIVE, Match.Status.ARCHIVED},
    Match.Status.UPLOADED:   {Match.Status.PROCESSING, Match.Status.ARCHIVED},
    Match.Status.PROCESSING: {Match.Status.COMPLETED, Match.Status.FAILED, Match.Status.UPLOADED},  # UPLOADED = cancel
    Match.Status.COMPLETED:  {Match.Status.PROCESSING, Match.Status.ARCHIVED},
    Match.Status.FAILED:     {Match.Status.UPLOADED, Match.Status.ARCHIVED},
    Match.Status.LIVE:       {Match.Status.PROCESSING, Match.Status.COMPLETED, Match.Status.ARCHIVED},
    Match.Status.ARCHIVED:   {Match.Status.DRAFT, Match.Status.SCHEDULED, Match.Status.UPLOADED, Match.Status.COMPLETED},
}


def can_transition(from_status: str, to_status: str) -> bool:
    """Return True if the status transition is valid."""
    allowed = VALID_TRANSITIONS.get(from_status, set())
    return to_status in allowed


def transition_status(match: Match, new_status: str, *, save: bool = True) -> Match:
    """
    Transition a match to *new_status*.  Raises ValueError if the
    transition is not allowed by the state machine.
    """
    if match.status == new_status:
        return match
    if not can_transition(match.status, new_status):
        raise ValueError(
            f"Cannot transition match from '{match.status}' to '{new_status}'. "
            f"Allowed: {sorted(VALID_TRANSITIONS.get(match.status, set()))}."
        )
    match.status = new_status
    if save:
        match.save(update_fields=["status"])
    return match


# ── Match creation helpers ────────────────────────────────────────────

def set_match_owner(match: Match, user) -> Match:
    """Assign the user and organization to the match (shared creation logic)."""
    match.uploaded_by = user
    match.organization = getattr(user, "organization", None)
    return match


def determine_initial_status(*, has_video: bool = False,
                                has_kickoff: bool = False) -> str:
    """Return the correct initial status for a new match."""
    if has_video:
        return Match.Status.UPLOADED
    if has_kickoff:
        return Match.Status.SCHEDULED
    return Match.Status.DRAFT


# ── Public label mapping ─────────────────────────────────────────────

PUBLIC_LABEL_MAP = {
    Match.Status.DRAFT:      None,        # not publicly visible
    Match.Status.SCHEDULED:  "Upcoming",
    Match.Status.UPLOADED:   "Upcoming",  # uploaded with kickoff = fixture
    Match.Status.PROCESSING: None,        # hide from public
    Match.Status.COMPLETED:  "Completed",
    Match.Status.FAILED:     None,        # never show publicly
    Match.Status.LIVE:       "Live",
    Match.Status.ARCHIVED:   None,        # never show publicly
}

# Statuses safe to display on the public website
PUBLIC_SAFE_STATUSES = frozenset(
    s for s, label in PUBLIC_LABEL_MAP.items() if label is not None
)


def public_label(status: str, *, workflow_state: str | None = None) -> str | None:
    """
    Map an internal status to a clean public-facing label.
    Returns None if the status should NOT be shown publicly.
    """
    if workflow_state == "cancelled":
        return "Cancelled"
    return PUBLIC_LABEL_MAP.get(status)


def is_public_safe(status: str) -> bool:
    """Return True if matches with this status can appear on public pages."""
    return status in PUBLIC_SAFE_STATUSES


# ── Attach helpers ────────────────────────────────────────────────────

# ── Duplicate detection ───────────────────────────────────────────────

def check_duplicate(org, *, home_team: str = None, away_team: str = None,
                    kickoff=None, exclude_pk=None):
    """
    Return an existing match if one looks like a duplicate, else None.
    A duplicate is same home/away team names and same kickoff within the org.
    """
    if not (org and home_team and away_team and kickoff):
        return None
    qs = Match.objects.filter(
        organization=org,
        team_1_name__iexact=home_team.strip(),
        team_2_name__iexact=away_team.strip(),
        scheduled_kickoff=kickoff,
    ).exclude(is_archived=True)
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    return qs.first()


# ── Attach helpers ────────────────────────────────────────────────────

def attach_upload(match: Match, video_file, *, title: str = None,
                  description: str = None, save: bool = True) -> Match:
    """
    Attach an uploaded video to an existing match.
    Validates the match is in draft/scheduled state.
    """
    if match.status not in (Match.Status.DRAFT, Match.Status.SCHEDULED):
        raise ValueError("Can only attach uploads to draft or scheduled matches.")
    match.video = video_file
    match.source_type = Match.SourceType.UPLOAD
    match.status = Match.Status.UPLOADED
    if title:
        match.title = title
    if description:
        match.description = description
    if save:
        match.save()
    return match


def attach_live(match: Match, live_session, *, save: bool = True) -> Match:
    """
    Link a live session to an existing match.
    Validates the match is in draft/scheduled/live state.
    """
    if match.status not in (Match.Status.DRAFT, Match.Status.SCHEDULED, Match.Status.LIVE):
        raise ValueError("Can only start live on draft, scheduled, or already-live matches.")
    match.live_session = live_session
    match.source_type = Match.SourceType.LIVE
    match.status = Match.Status.LIVE
    if save:
        match.save(update_fields=["live_session", "source_type", "status"])
    return match
