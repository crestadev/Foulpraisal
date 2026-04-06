"""
Audit logging service — records sensitive actions for accountability.

Usage:
    from services.audit import log_action
    log_action(
        action="match_visibility_change",
        actor=request.user,
        target=match,
        old_state={"visibility": "org_only"},
        new_state={"visibility": "public"},
    )
"""
import logging

from apps.roles_permissions.models import AuditLog

logger = logging.getLogger(__name__)


def log_action(
    *,
    action,
    actor=None,
    organization=None,
    target=None,
    target_type=None,
    target_id=None,
    target_label="",
    old_state=None,
    new_state=None,
    metadata=None,
    ip_address=None,
    request=None,
):
    """
    Create an AuditLog entry.

    *target* can be a model instance — target_type, target_id, and
    organization are auto-resolved from it if not given explicitly.
    *request* can be passed to auto-extract ip_address.
    """
    if target is not None:
        if target_type is None:
            target_type = type(target).__name__
        if target_id is None:
            target_id = getattr(target, "pk", None)
        if not target_label:
            target_label = str(target)[:200]
        if organization is None:
            organization = getattr(target, "organization", None)

    # Resolve actor's org if still None
    if organization is None and actor and hasattr(actor, "organization"):
        organization = actor.organization

    if ip_address is None and request is not None:
        ip_address = (
            request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")[0].strip()
            or request.META.get("REMOTE_ADDR")
        )

    try:
        entry = AuditLog.objects.create(
            action=action,
            actor=actor,
            organization=organization,
            target_type=target_type or "",
            target_id=target_id,
            target_label=target_label,
            old_state=old_state,
            new_state=new_state,
            metadata=metadata,
            ip_address=ip_address,
        )
        logger.info(
            "AUDIT: action=%s actor=%s target=%s#%s",
            action,
            actor.username if actor else "system",
            target_type,
            target_id,
        )
        return entry
    except Exception:
        logger.exception("Failed to write audit log: action=%s", action)
        return None
