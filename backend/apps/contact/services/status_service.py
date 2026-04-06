"""
Thread status transition rules for the support system.

Statuses: OPEN → CLOSED

Rules:
- New request starts as OPEN.
- Replies keep the thread OPEN (no automatic transitions).
- CLOSED threads are locked — no replies allowed (unless admin/owner reopens).
- Manual status transitions by admin/owner: OPEN ↔ CLOSED.
"""

from ..models import ContactRequest

Status = ContactRequest.Status


def is_reply_allowed(contact_req, *, is_sender: bool) -> tuple[bool, str]:
    """
    Check whether a reply is allowed on this thread given the current status.
    Returns (allowed: bool, reason: str).
    """
    if contact_req.status == Status.CLOSED:
        return False, "This request is closed. Please create a new request if you still need help."
    return True, ""


def apply_reply_status_transition(contact_req, *, is_sender: bool) -> bool:
    """
    Apply automatic status transition after a reply is saved.
    Returns True if the status was changed.
    With OPEN/CLOSED only, replies don't change the status.
    """
    return False


# Manual status transitions allowed for admin/owner
ALLOWED_TRANSITIONS = {
    Status.OPEN: [Status.CLOSED],
    Status.CLOSED: [Status.OPEN],
}


def is_status_transition_allowed(current: str, target: str) -> tuple[bool, str]:
    """Check if a manual status transition is allowed."""
    allowed = ALLOWED_TRANSITIONS.get(current, [])
    if target in allowed:
        return True, ""
    return False, f"Cannot transition from {current} to {target}."
