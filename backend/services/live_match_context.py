"""
Live-match context helpers.
Provides event summaries and full live context for Match records
that originate from live sessions (source_type='live').
"""
from apps.live_mode.models import LiveSession, LiveMatchEvent, LiveIncident


def get_match_event_summary(match):
    """Lightweight event counts for list views."""
    session = _get_session(match)
    if not session:
        return None
    events = LiveMatchEvent.objects.filter(live_session=session)
    return {
        "goals": events.filter(event_type="goal").count(),
        "yellow_cards": events.filter(event_type="yellow_card").count(),
        "red_cards": events.filter(event_type="red_card").count(),
        "has_full_time": events.filter(event_type="full_time").exists(),
    }


def get_live_context(match):
    """Full live-session context for the match detail view."""
    session = _get_session(match)
    if not session:
        return None
    summary = get_match_event_summary(match)
    total = session.incidents.count()
    pending = session.incidents.filter(
        status="ready_for_review", final_decision="pending",
    ).count()
    return {
        "session_id": session.pk,
        "session_status": session.status,
        "total_incidents": total,
        "pending_incidents": pending,
        "total_events": session.match_events.count(),
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "ended_at": session.ended_at.isoformat() if session.ended_at else None,
        "full_recording_duration_seconds": session.full_recording_duration_seconds,
        "source_type": session.source_type,
        "source_label": session.source_label,
        "event_summary": summary,
    }


def _get_session(match):
    """Resolve the live session for a match (check both FK directions)."""
    # Prefer the direct FK on Match
    if match.live_session_id:
        return match.live_session
    # Fall back to reverse OneToOne from LiveSession.match
    session = getattr(match, "live_session_obj", None)
    if session:
        return session
    return None
