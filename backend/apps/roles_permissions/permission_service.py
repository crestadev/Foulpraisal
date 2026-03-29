"""
Centralized permission service — all role, access, and policy checks in one place.
Import this instead of scattering inline permission logic in views.
"""
from .role_constants import (
    SYSTEM_OWNER, ORG_ADMIN, REFEREE, ANALYST,
)


def get_role_name(user):
    """Return the V1 role name string for a user."""
    if not user or not user.is_authenticated:
        return None
    if getattr(user, "is_system_owner", False):
        return SYSTEM_OWNER
    try:
        return user.user_role.role.name
    except Exception:
        from .role_constants import LEGACY_ROLE_MAP
        return LEGACY_ROLE_MAP.get(getattr(user, "role", ""), None)


def is_org_admin(user):
    return get_role_name(user) == ORG_ADMIN


def is_referee(user):
    return get_role_name(user) == REFEREE


def is_analyst(user):
    return get_role_name(user) == ANALYST


def is_system_owner(user):
    return getattr(user, "is_system_owner", False)


# ── Match Access ──────────────────────────────────────────────────────

def can_access_match(user, match):
    """Check if user can view a match (org scoping)."""
    if is_system_owner(user):
        return True
    org = getattr(user, "organization_id", None)
    return org is not None and match.organization_id == org


def can_view_live(user):
    """Check if user can view/list live sessions in their org."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, REFEREE)


def can_operate_live(user):
    """Check if user can start/stop/operate live sessions."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, REFEREE)


def can_manage_live(user):
    """Check if user can manage (delete/configure) any live session in the org."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_add_live_events(user):
    """Check if user can add match events (goal, card, etc.) during live."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, REFEREE)


def can_review_live_incidents(user):
    """Check if user can review live incidents."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, REFEREE, ANALYST)


def can_review_incidents(user):
    """Check if user can review foul incidents."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, REFEREE, ANALYST)


def can_publish_match(user):
    """Only Org Admin can change match visibility."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_manage_members(user):
    """Only Org Admin can manage members."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_manage_subscription(user):
    """Only Org Admin can manage subscription."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


# ── Delete / Archive Policy ──────────────────────────────────────────

def can_archive_match(user, match):
    """Org Admin can archive draft/incomplete matches in their org."""
    if is_system_owner(user):
        return True
    if not can_access_match(user, match):
        return False
    return is_org_admin(user)


def can_hard_delete_temporary(user, match):
    """
    Org Admin or the uploader can hard-delete only temporary/unsynced data.
    A match is considered temporary if it has no imported live data
    and no completed analysis.
    """
    if is_system_owner(user):
        return True
    if not can_access_match(user, match):
        return False
    # Allow org admins or the analyst who uploaded the match
    is_uploader = match.uploaded_by_id == user.pk
    if not is_org_admin(user) and not is_uploader:
        return False
    # Block deletion of finalized records
    if match.imported_from_live_at:
        return False
    if match.status == "completed":
        return False
    return True


def can_hard_delete_any(user):
    """Only System Owner can hard-delete any record."""
    return is_system_owner(user)


def can_delete_live_session(user, session):
    """
    Org Admin can delete a live session only if it's temporary
    (not yet imported into match).
    """
    if is_system_owner(user):
        return True
    org = getattr(user, "organization_id", None)
    if not org or session.organization_id != org:
        return False
    if not is_org_admin(user):
        return False
    # Block if already imported
    try:
        match = session.match
        if match and match.imported_from_live_at:
            return False
    except Exception:
        pass
    return True


# ── Publication / Visibility ──────────────────────────────────────────

def is_match_visible_to_public(match):
    """Check if a match is visible to unauthenticated public users."""
    return getattr(match, "visibility", "org_only") == "public"


def is_match_visible_to_user(user, match):
    """Check if a match is visible to a specific user."""
    visibility = getattr(match, "visibility", "org_only")
    if visibility == "public":
        return True
    if not user or not user.is_authenticated:
        return False
    if is_system_owner(user):
        return True
    if visibility == "private":
        # Only the uploader and org admin can see private matches
        return (
            match.uploaded_by_id == user.pk
            or (match.organization_id == getattr(user, "organization_id", None) and is_org_admin(user))
        )
    # org_only — any member of the same org
    return match.organization_id == getattr(user, "organization_id", None)
