"""
Reply creation and validation for support threads.
"""

from ..models import ContactRequest, ContactReply
from .status_service import is_reply_allowed, apply_reply_status_transition


def get_author_role(user, contact_req) -> str | None:
    """
    Determine the author role for a reply.
    Returns role string or None if the user has no permission to reply.
    """
    if getattr(user, "is_system_owner", False):
        return "Foulpraisal Support"

    if contact_req.sender_id == user.id:
        return contact_req.sender_role or "Member"

    if contact_req.target_type == ContactRequest.TargetType.ORG_ADMIN:
        from apps.roles_permissions.utils import user_has_permission
        if (
            user.organization_id
            and contact_req.sender_organization_id == user.organization_id
            and user_has_permission(user, "members.view")
        ):
            return "Organization Admin"

    return None


def create_reply(user, contact_req, message: str) -> tuple[ContactReply | None, str, bool]:
    """
    Create a reply on a support thread with full rule enforcement.

    Returns (reply, error_message, status_changed).
    - reply is None if validation failed; error_message explains why.
    - status_changed is True if the thread status was auto-updated.
    """
    author_role = get_author_role(user, contact_req)
    if author_role is None:
        return None, "Permission denied.", False

    is_sender = (contact_req.sender_id == user.id)

    allowed, reason = is_reply_allowed(contact_req, is_sender=is_sender)
    if not allowed:
        return None, reason, False

    reply = ContactReply.objects.create(
        request=contact_req,
        author=user,
        author_name=user.get_full_name() or user.username,
        author_role=author_role,
        message=message,
    )

    status_changed = apply_reply_status_transition(contact_req, is_sender=is_sender)

    # Audit log
    from apps.owner_portal.models import AuditLog
    action = f"Replied to support request '{contact_req.subject}'"
    if status_changed:
        action += f" (status → {contact_req.status})"
    AuditLog.objects.create(
        actor=user,
        action=action,
        target_type="contact_request",
        target_id=contact_req.pk,
        details={"author_role": author_role, "reply_id": reply.pk, "status_changed": status_changed},
    )

    return reply, "", status_changed
