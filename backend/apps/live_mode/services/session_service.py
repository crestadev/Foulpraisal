"""
Session lifecycle service.
"""
import logging
from django.utils import timezone
from ..models import LiveSession

logger = logging.getLogger(__name__)


def create_session(organization, user, source_type="screen", source_label="", name=""):
    """Create a new live session in CREATED state."""
    session = LiveSession.objects.create(
        organization=organization,
        created_by=user,
        name=name,
        source_type=source_type,
        source_label=source_label,
        status=LiveSession.Status.CREATED,
    )
    logger.info("Created LiveSession %s for org %s", session.pk, organization.pk)
    return session


def start_session(session):
    """Transition session to RUNNING. Returns (session, error_msg)."""
    if session.status != LiveSession.Status.CREATED:
        return session, f"Cannot start session in '{session.status}' state."
    session.status = LiveSession.Status.RUNNING
    session.started_at = timezone.now()
    session.save(update_fields=["status", "started_at", "updated_at"])
    logger.info("Started LiveSession %s", session.pk)
    return session, None


def stop_session(session):
    """Transition session to STOPPED. Returns (session, error_msg)."""
    if session.status not in (LiveSession.Status.RUNNING, LiveSession.Status.STOPPING):
        return session, f"Cannot stop session in '{session.status}' state."
    session.status = LiveSession.Status.STOPPED
    session.ended_at = timezone.now()
    session.save(update_fields=["status", "ended_at", "updated_at"])
    logger.info("Stopped LiveSession %s", session.pk)
    return session, None
