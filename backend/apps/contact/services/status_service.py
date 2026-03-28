"""
Thread status transition rules for the support system.

Statuses: OPEN → IN_PROGRESS → RESOLVED → CLOSED

Rules:
- New request starts as OPEN.
- Any reply on an OPEN thread moves it to IN_PROGRESS.
- Requester reply on a RESOLVED thread reopens it to IN_PROGRESS.
- Admin/Support reply on a RESOLVED thread keeps it RESOLVED.
- CLOSED threads are locked — no replies allowed (unless system owner reopens).
- Manual status transitions by admin/owner follow allowed_transitions.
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
    """
    changed = False

    if contact_req.status == Status.OPEN:
        # Any reply on OPEN → IN_PROGRESS
        contact_req.status = Status.IN_PROGRESS
        changed = True

    elif contact_req.status == Status.RESOLVED and is_sender:
        # Requester reply on RESOLVED → reopen to IN_PROGRESS
        contact_req.status = Status.IN_PROGRESS
        changed = True

    # Admin/Support reply on RESOLVED → stays RESOLVED (no change)
    # IN_PROGRESS → stays IN_PROGRESS (no change)

    if changed:
        contact_req.save(update_fields=["status", "updated_at"])

    return changed


# Manual status transitions allowed for admin/owner
ALLOWED_TRANSITIONS = {
    Status.OPEN: [Status.IN_PROGRESS, Status.RESOLVED, Status.CLOSED],
    Status.IN_PROGRESS: [Status.OPEN, Status.RESOLVED, Status.CLOSED],
    Status.RESOLVED: [Status.OPEN, Status.IN_PROGRESS, Status.CLOSED],
    Status.CLOSED: [Status.OPEN, Status.IN_PROGRESS],  # reopen only by admin/owner
}


def is_status_transition_allowed(current: str, target: str) -> tuple[bool, str]:
    """Check if a manual status transition is allowed."""
    allowed = ALLOWED_TRANSITIONS.get(current, [])
    if target in allowed:
        return True, ""
    return False, f"Cannot transition from {current} to {target}."
