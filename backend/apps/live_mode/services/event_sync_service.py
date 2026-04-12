"""
Real-time LiveMatchEvent → MatchEvent sync.

Mirrors live events into MatchEvent immediately on create / update / delete
so public pages show scores and timeline during live play.

Uses the same (match, live_event) idempotency key as post_live_import,
so the final import at session stop gracefully updates existing records.
"""
import logging

logger = logging.getLogger(__name__)

# Same mapping as post_live_import._LIVE_TO_MATCH_EVENT_TYPE
_TYPE_MAP = {
    "goal": "goal",
    "yellow_card": "yellow_card",
    "red_card": "red_card",
    "substitution": "substitution",
    "kick_off": "kick_off",
    "half_time": "half_time",
    "full_time": "full_time",
    "foul_review": "foul_review",
    "penalty": "note",
    "corner": "note",
    "free_kick": "note",
    "offside": "note",
    "injury": "note",
    "var_check": "note",
    "resume_play": "note",
}


def sync_live_event_to_match(live_event):
    """Create or update a MatchEvent mirroring the given LiveMatchEvent."""
    match = getattr(live_event.live_session, "match", None)
    if not match:
        return

    from apps.matches.models import MatchEvent

    event_type = _TYPE_MAP.get(live_event.event_type, "note")

    note = live_event.note or ""
    if event_type == "note" and live_event.event_type != "note":
        prefix = live_event.get_event_type_display()
        note = f"[{prefix}] {note}".strip() if note else prefix

    is_public = event_type != "note" or live_event.event_type in (
        "penalty", "corner", "injury",
    )

    MatchEvent.objects.update_or_create(
        match=match,
        live_event=live_event,
        defaults={
            "event_type": event_type,
            "event_timestamp": live_event.event_timestamp,
            "offset_seconds": live_event.offset_seconds,
            "team": live_event.team,
            "primary_player_name": live_event.primary_player_name,
            "secondary_player_name": live_event.secondary_player_name,
            "note": note,
            "source": MatchEvent.Source.LIVE,
            "is_public": is_public,
            "created_by": live_event.created_by,
        },
    )


def delete_match_event_for(live_event):
    """Remove the MatchEvent linked to the given LiveMatchEvent."""
    match = getattr(live_event.live_session, "match", None)
    if not match:
        return

    from apps.matches.models import MatchEvent

    MatchEvent.objects.filter(match=match, live_event=live_event).delete()
