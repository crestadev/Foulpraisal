"""
Review service — approve / reject / dismiss incidents.

When a reviewer marks an incident as FOUL:
  1. A ``LiveMatchEvent(foul_review)`` is auto-created on the session timeline.
  2. If the session is linked to a Match, a ``MatchEvent(foul_review)`` is
     also created so the match-level timeline updates immediately.

When the decision is changed to NO_FOUL or DISMISSED both events are removed.
"""
import logging
from django.utils import timezone
from ..models import LiveIncident, LiveMatchEvent

logger = logging.getLogger(__name__)


REVIEWABLE_STATUSES = {
    LiveIncident.Status.READY_FOR_REVIEW,
    LiveIncident.Status.REVIEWED,
    LiveIncident.Status.DISMISSED,
}


def review_incident(incident, decision, review_note=""):
    """
    Apply a review decision to an incident.
    Returns (incident, error_msg).
    """
    if incident.status not in REVIEWABLE_STATUSES:
        return incident, f"Cannot review incident in '{incident.status}' status."

    if decision == "foul":
        incident.final_decision = LiveIncident.Decision.FOUL
        incident.status = LiveIncident.Status.REVIEWED
    elif decision == "no_foul":
        incident.final_decision = LiveIncident.Decision.NO_FOUL
        incident.status = LiveIncident.Status.REVIEWED
    elif decision == "dismissed":
        incident.final_decision = LiveIncident.Decision.DISMISSED
        incident.status = LiveIncident.Status.DISMISSED
    else:
        return incident, f"Invalid decision: {decision}"

    incident.review_note = review_note
    incident.save(update_fields=[
        "final_decision", "status", "review_note", "updated_at",
    ])

    # ── Sync timeline events (live + match) ──────────
    _sync_foul_event(incident, decision)

    logger.info(
        "Reviewed incident %s: decision=%s", incident.pk, decision
    )
    return incident, None


def _sync_foul_event(incident, decision):
    """
    Create or remove foul_review events linked to this incident.

    Syncs both:
      - LiveMatchEvent  (live session timeline)
      - MatchEvent      (match-level timeline shown in MatchEventsTab & public)

    foul        → ensure both events exist
    no_foul / dismissed → remove both events
    """
    session = incident.live_session
    match = getattr(session, "match", None)

    if decision == "foul":
        # ── LiveMatchEvent ──
        live_evt, created = LiveMatchEvent.objects.get_or_create(
            incident=incident,
            defaults={
                "live_session": session,
                "event_type": LiveMatchEvent.EventType.FOUL_REVIEW,
                "event_timestamp": incident.incident_timestamp or timezone.now(),
                "offset_seconds": incident.offset_seconds,
                "note": incident.review_note or "Foul confirmed",
                "source": LiveMatchEvent.Source.SYSTEM,
            },
        )
        if created:
            logger.info("Auto-created live foul_review event for incident %s", incident.pk)

        # ── MatchEvent (if session linked to a match) ──
        if match:
            from apps.matches.models import MatchEvent
            MatchEvent.objects.get_or_create(
                match=match,
                live_event=live_evt,
                defaults={
                    "event_type": "foul_review",
                    "event_timestamp": incident.incident_timestamp or timezone.now(),
                    "offset_seconds": incident.offset_seconds,
                    "note": incident.review_note or "Foul confirmed",
                    "source": MatchEvent.Source.LIVE,
                    "is_public": True,
                },
            )
            logger.info("Auto-created match foul_review event for incident %s", incident.pk)
    else:
        # ── Remove LiveMatchEvent ──
        live_evts = LiveMatchEvent.objects.filter(incident=incident)
        live_evt_ids = list(live_evts.values_list("pk", flat=True))
        deleted, _ = live_evts.delete()
        if deleted:
            logger.info("Removed live foul_review event for incident %s (decision=%s)", incident.pk, decision)

        # ── Remove linked MatchEvent ──
        if match and live_evt_ids:
            from apps.matches.models import MatchEvent
            m_deleted, _ = MatchEvent.objects.filter(match=match, live_event_id__in=live_evt_ids).delete()
            if m_deleted:
                logger.info("Removed match foul_review event for incident %s", incident.pk)
