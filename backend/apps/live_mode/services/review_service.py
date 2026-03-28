"""
Review service — approve / reject / dismiss incidents.
"""
import logging
from ..models import LiveIncident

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
    logger.info(
        "Reviewed incident %s: decision=%s", incident.pk, decision
    )
    return incident, None
