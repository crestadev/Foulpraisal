"""
Match event service — CRUD, validation, and public-facing helpers.

All match-event mutations MUST go through this module so singleton
constraints and ordering rules are enforced in exactly one place.

Football rules enforced:
  - Match structure: kick-off 1H → half-time → kick-off 2H → full-time
  - Goals / cards / subs / fouls only during active play (between a
    kick-off and its matching half-time / full-time)
  - Max 5 substitutions per team per match (IFAB Law 3)
  - Team is required for goal, card, sub, foul events
"""
from collections import Counter

from django.db import models

from apps.matches.models import Match, MatchEvent, MatchTeamAssignment


# ── Ordered singleton markers ─────────────────────────────────────────

_MARKER_ORDER = [
    "kickoff_first_half",
    "kick_off",         # legacy alias
    "half_time",
    "kickoff_second_half",
    "full_time",
]

# Events that can only happen while the ball is in play
_IN_PLAY_TYPES = {
    "goal", "yellow_card", "red_card", "substitution", "foul_review",
}

# Max subs per team per match (IFAB Law 3, permanent rule since 2022)
MAX_SUBS_PER_TEAM = 5


def _marker_rank(event_type):
    """Return ordering rank for a marker type, or None if not a marker."""
    try:
        return _MARKER_ORDER.index(event_type)
    except ValueError:
        return None


def _get_play_periods(match, exclude_event_id=None):
    """Return list of (start_offset, end_offset|None) pairs for active play.

    A play period runs from a kick-off to the next half-time / full-time.
    If the closing marker hasn't been added yet, end is None (open-ended).
    """
    qs = (
        MatchEvent.objects
        .filter(match=match, event_type__in=_MARKER_ORDER)
        .exclude(status="hidden")
    )
    if exclude_event_id:
        qs = qs.exclude(pk=exclude_event_id)
    markers = {m.event_type: m.offset_seconds for m in qs if m.offset_seconds is not None}

    periods = []
    # 1st half: kickoff_first_half → half_time
    k1 = markers.get("kickoff_first_half") or markers.get("kick_off")
    if k1 is not None:
        periods.append((k1, markers.get("half_time")))
    # 2nd half: kickoff_second_half → full_time
    k2 = markers.get("kickoff_second_half")
    if k2 is not None:
        periods.append((k2, markers.get("full_time")))
    return periods


def _offset_in_play(offset, periods):
    """True if *offset* falls within any active play period."""
    if not periods:
        return True           # no markers yet — allow freely
    for start, end in periods:
        if end is not None:
            if start <= offset <= end:
                return True
        else:
            if offset >= start:
                return True
    return False


# ── Validation ────────────────────────────────────────────────────────


class EventValidationError(Exception):
    """Raised when event data violates business rules."""
    pass


def validate_event(match, event_type, offset_seconds, team=None,
                   exclude_event_id=None):
    """Validate an event before create / update.

    Raises ``EventValidationError`` with a user-facing message.
    """
    # 1. Singleton check
    if event_type in MatchEvent.SINGLETON_EVENT_TYPES:
        qs = MatchEvent.objects.filter(
            match=match,
            event_type=event_type,
        ).exclude(status="hidden")
        if exclude_event_id:
            qs = qs.exclude(pk=exclude_event_id)
        if qs.exists():
            label = dict(MatchEvent.EventType.choices).get(event_type, event_type)
            raise EventValidationError(
                f"A '{label}' event already exists for this match."
            )

    # 2. Ordering sanity: marker must not violate sequence
    new_rank = _marker_rank(event_type)
    if new_rank is not None and offset_seconds is not None:
        existing_markers = (
            MatchEvent.objects
            .filter(match=match)
            .exclude(status="hidden")
            .filter(event_type__in=_MARKER_ORDER)
        )
        if exclude_event_id:
            existing_markers = existing_markers.exclude(pk=exclude_event_id)

        for m in existing_markers:
            m_rank = _marker_rank(m.event_type)
            if m_rank is None or m.offset_seconds is None:
                continue
            if new_rank < m_rank and offset_seconds > m.offset_seconds:
                raise EventValidationError(
                    f"'{event_type}' must occur before '{m.event_type}' "
                    f"(at {m.offset_seconds}s)."
                )
            if new_rank > m_rank and offset_seconds < m.offset_seconds:
                raise EventValidationError(
                    f"'{event_type}' must occur after '{m.event_type}' "
                    f"(at {m.offset_seconds}s)."
                )

    # 3. Team requirement for player-specific events
    team_required_types = {
        "goal", "yellow_card", "red_card", "substitution", "foul_review",
    }
    if event_type in team_required_types and team is None:
        raise EventValidationError(
            f"Team is required for '{event_type}' events."
        )

    # 4. offset_seconds required for all events except notes
    if event_type != "note" and offset_seconds is None:
        raise EventValidationError("Timestamp is required for this event type.")

    # 5. In-play events must fall within an active play period
    #    (between a kick-off and the matching half-time / full-time).
    if event_type in _IN_PLAY_TYPES and offset_seconds is not None:
        periods = _get_play_periods(match, exclude_event_id)
        if periods and not _offset_in_play(offset_seconds, periods):
            raise EventValidationError(
                "This event can only be added during active play — "
                "between a kick-off and half-time / full-time."
            )

    # 6. Substitution limit — IFAB Law 3: max 5 per team per match
    if event_type == "substitution" and team is not None:
        sub_qs = MatchEvent.objects.filter(
            match=match, event_type="substitution", team=team,
        ).exclude(status="hidden")
        if exclude_event_id:
            sub_qs = sub_qs.exclude(pk=exclude_event_id)
        if sub_qs.count() >= MAX_SUBS_PER_TEAM:
            team_name = getattr(team, "name", "This team")
            raise EventValidationError(
                f"{team_name} already has {MAX_SUBS_PER_TEAM} substitutions "
                f"(maximum allowed per match)."
            )


# ── CRUD operations ───────────────────────────────────────────────────


def create_event(match, event_type, offset_seconds=None, match_minute=None,
                 team=None, primary_player_name="", secondary_player_name="",
                 note="", source="manual", status="confirmed",
                 created_by=None):
    """Create a validated match event.

    Returns the new MatchEvent instance.
    Raises ``EventValidationError`` on invalid data.
    """
    validate_event(match, event_type, offset_seconds, team=team)

    if match_minute is None and offset_seconds is not None:
        match_minute = int(offset_seconds / 60)

    event = MatchEvent.objects.create(
        match=match,
        event_type=event_type,
        offset_seconds=offset_seconds,
        match_minute=match_minute,
        team=team,
        primary_player_name=primary_player_name,
        secondary_player_name=secondary_player_name,
        note=note,
        source=source,
        status=status,
        is_public=(status == "confirmed"),
        created_by=created_by,
    )
    return event


def update_event(event, **kwargs):
    """Update a match event with validation.

    Accepts keyword arguments for any mutable field.
    Returns the updated event.
    """
    event_type = kwargs.get("event_type", event.event_type)
    offset_seconds = kwargs.get("offset_seconds", event.offset_seconds)
    team = kwargs.get("team", event.team)

    # If team is being set as an id, resolve it
    if "team" in kwargs and kwargs["team"] is not None and not hasattr(kwargs["team"], "pk"):
        from apps.matches.models import Team as TeamModel
        team = TeamModel.objects.filter(pk=kwargs["team"]).first()

    validate_event(
        event.match, event_type, offset_seconds,
        team=team, exclude_event_id=event.pk,
    )

    for field, value in kwargs.items():
        if field == "match_minute" and value is None and "offset_seconds" in kwargs:
            value = int(kwargs["offset_seconds"] / 60) if kwargs["offset_seconds"] is not None else None
        setattr(event, field, value)

    # Sync is_public with status
    if "status" in kwargs:
        event.is_public = (kwargs["status"] == "confirmed")

    # Auto-compute match_minute if only offset changed
    if "offset_seconds" in kwargs and "match_minute" not in kwargs:
        if event.offset_seconds is not None:
            event.match_minute = int(event.offset_seconds / 60)

    event.save()
    return event


def hide_event(event):
    """Soft-delete an event by marking it hidden."""
    event.status = "hidden"
    event.is_public = False
    event.save(update_fields=["status", "is_public", "updated_at"])
    return event


def delete_event(event):
    """Permanently delete an event."""
    event.delete()


# ── Query helpers ─────────────────────────────────────────────────────


def list_match_events(match, include_hidden=False):
    """Return all events for workspace display."""
    qs = match.events.select_related("team", "created_by").order_by(
        "offset_seconds", "created_at",
    )
    if not include_hidden:
        qs = qs.exclude(status="hidden")
    return qs


def list_confirmed_public_events(match):
    """Return only confirmed events for the public page.

    This is THE query that feeds the public timeline + stats.
    """
    return (
        match.events
        .filter(status="confirmed", is_public=True)
        .exclude(event_type="note")
        .select_related("team")
        .order_by("offset_seconds", "created_at")
    )


def compute_public_stats(match):
    """Derive summary stat counts from confirmed events.

    Returns a dict like:
        {"goals": {"home": 2, "away": 1}, "yellow_cards": ...}

    Uses team slot assignments to determine home (slot 1) vs away (slot 2).
    """
    confirmed = list_confirmed_public_events(match)

    # Resolve team slots
    slots = {}
    for ta in MatchTeamAssignment.objects.filter(match=match):
        slots[ta.team_id] = ta.slot  # 1 = home, 2 = away

    stat_types = {
        "goal": "goals",
        "yellow_card": "yellow_cards",
        "red_card": "red_cards",
        "substitution": "substitutions",
    }

    stats = {
        label: {"home": 0, "away": 0}
        for label in stat_types.values()
    }

    for event in confirmed:
        stat_key = stat_types.get(event.event_type)
        if stat_key and event.team_id:
            slot = slots.get(event.team_id)
            if slot == 1:
                stats[stat_key]["home"] += 1
            elif slot == 2:
                stats[stat_key]["away"] += 1

    return stats
