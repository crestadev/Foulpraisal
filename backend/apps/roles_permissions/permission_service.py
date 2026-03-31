"""
Centralized permission service — all role, access, and policy checks in one place.
Import this instead of scattering inline permission logic in views.

V1 Role Matrix (final):
  System Owner    — unrestricted
  Org Admin       — full org management, publish, archive, delete temporary
  Team Manager    — assigned-team administration only
  Match Official  — live operate, flag incidents, add events, view
  Analyst         — review, analysis, trim, post-live review, view
  Public User     — no login, read-only public web (handled by AllowAny views)
"""
from .role_constants import (
    SYSTEM_OWNER, ORG_ADMIN, TEAM_MANAGER, MATCH_OFFICIAL, ANALYST,
    REFEREE,  # legacy alias
)


# ── Role Resolution ──────────────────────────────────────────────────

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


def is_team_manager(user):
    return get_role_name(user) == TEAM_MANAGER


def is_match_official(user):
    return get_role_name(user) == MATCH_OFFICIAL


def is_referee(user):
    """Legacy alias for is_match_official."""
    return is_match_official(user)


def is_analyst(user):
    return get_role_name(user) == ANALYST


def is_system_owner(user):
    return getattr(user, "is_system_owner", False)


# ── Org Scoping ──────────────────────────────────────────────────────

def _same_org(user, entity):
    """Check if user's org matches entity's organization_id."""
    org = getattr(user, "organization_id", None)
    return org is not None and getattr(entity, "organization_id", None) == org


# ── Match Access ──────────────────────────────────────────────────────

def can_access_match(user, match):
    """Check if user can view a match (org scoping)."""
    if is_system_owner(user):
        return True
    return _same_org(user, match)


def can_create_match(user):
    """Only Org Admin can create matches in V1."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_update_match(user, match):
    """Org Admin can update any match in their org."""
    if is_system_owner(user):
        return True
    if not can_access_match(user, match):
        return False
    return is_org_admin(user)


# ── Live Mode ────────────────────────────────────────────────────────

def can_view_live(user):
    """Org Admin, Match Official, or Analyst (read-only) can view live sessions."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, MATCH_OFFICIAL, ANALYST)


def can_operate_live(user):
    """Only Org Admin or Match Official can start/stop/operate live sessions."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, MATCH_OFFICIAL)


def can_manage_live(user):
    """Only Org Admin can manage (delete/configure) any live session."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_add_live_events(user):
    """Org Admin or Match Official can add match events during live."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, MATCH_OFFICIAL)


def can_review_live_incidents(user):
    """Org Admin, Match Official, or Analyst can review live incidents."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, MATCH_OFFICIAL, ANALYST)


def can_review_incidents(user):
    """Org Admin, Match Official, or Analyst can review foul incidents."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, MATCH_OFFICIAL, ANALYST)


# ── Publication ──────────────────────────────────────────────────────

def can_publish_match(user):
    """Only Org Admin can change match visibility."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


# ── Members / Subscription / Settings ────────────────────────────────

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


# ── Team Manager Scoping ─────────────────────────────────────────────

def get_managed_team_ids(user):
    """Return set of team IDs this user is assigned to manage."""
    if is_system_owner(user) or is_org_admin(user):
        return None  # None = unrestricted (all teams)
    from .models import TeamManagerAssignment
    return set(
        TeamManagerAssignment.objects.filter(user=user)
        .values_list("team_id", flat=True)
    )


def can_manage_team(user, team):
    """
    Check if user can edit a specific team.
    Org Admin: any team in their org.
    Team Manager: only assigned teams.
    Everyone else: no.
    """
    if is_system_owner(user):
        return True
    if not _same_org(user, team):
        return False
    if is_org_admin(user):
        return True
    if is_team_manager(user):
        from .models import TeamManagerAssignment
        return TeamManagerAssignment.objects.filter(
            user=user, team=team
        ).exists()
    return False


def can_create_team(user):
    """Only Org Admin can create teams."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


# ══════════════════════════════════════════════════════════════════════
# DELETE / ARCHIVE / HARD-DELETE POLICY (V1 — CRITICAL)
#
# Three tiers:
#   archive (soft-delete)   → is_archived=True, record preserved
#   delete temporary        → hard-delete unsynced/draft data only
#   hard-delete any         → system owner emergency only
#
# Finalized = imported_from_live_at is set OR status=="completed"
# ══════════════════════════════════════════════════════════════════════

def _is_finalized(match):
    """A match is finalized if it has imported live data or is completed."""
    return bool(match.imported_from_live_at) or match.status == "completed"


# ── Match Delete / Archive ───────────────────────────────────────────

def can_archive_match(user, match):
    """Org Admin can archive any match in their org."""
    if is_system_owner(user):
        return True
    if not can_access_match(user, match):
        return False
    return is_org_admin(user)


def can_hard_delete_temporary(user, match):
    """
    Only Org Admin can hard-delete temporary/unsynced data.
    Finalized records CANNOT be hard-deleted by anyone except system owner.
    """
    if is_system_owner(user):
        return True
    if not can_access_match(user, match):
        return False
    if not is_org_admin(user):
        return False
    # Block deletion of finalized records
    if _is_finalized(match):
        return False
    return True


def can_hard_delete_any(user):
    """Only System Owner can hard-delete any record unconditionally."""
    return is_system_owner(user)


# ── Team Delete ──────────────────────────────────────────────────────

def can_delete_team(user, team):
    """
    Only Org Admin can delete teams in their org.
    Team managers, analysts, and match officials cannot delete teams.
    """
    if is_system_owner(user):
        return True
    if not _same_org(user, team):
        return False
    return is_org_admin(user)


# ── Live Session Delete ──────────────────────────────────────────────

def can_delete_live_session(user, session):
    """
    Org Admin can delete a live session only if it's temporary
    (not yet imported into match). Match officials cannot delete sessions.
    """
    if is_system_owner(user):
        return True
    if not _same_org(user, session):
        return False
    if not is_org_admin(user):
        return False
    # Block if already imported into match
    try:
        match = session.match
        if match and match.imported_from_live_at:
            return False
    except Exception:
        pass
    return True


# ── Live Incident Delete ─────────────────────────────────────────────

def can_delete_live_incident(user, incident):
    """
    Org Admin: can delete unsynced/non-finalized incidents.
    Match Official: can remove only their own accidental draft markers
                    if still captured/uploading (not yet reviewed/synced).
    Analyst: can dismiss in workflow but not hard-delete synced records.
    """
    if is_system_owner(user):
        return True
    session = incident.live_session
    if not _same_org(user, session):
        return False

    # Match Official — only own unsynced drafts
    if is_match_official(user):
        if incident.status in ("captured", "uploading"):
            return True
        return False

    # Analyst — can dismiss in workflow (handled in review) but not hard-delete synced
    if is_analyst(user):
        if incident.final_decision != "pending":
            return False  # already reviewed/synced
        return incident.status in ("captured", "uploading", "failed")

    # Org Admin — can delete non-finalized
    if is_org_admin(user):
        # Block if a synced MatchFoulIncident exists for this
        if incident.match_foul_records.exists():
            return False
        return True

    return False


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
        return (
            match.uploaded_by_id == user.pk
            or (match.organization_id == getattr(user, "organization_id", None) and is_org_admin(user))
        )
    # org_only — any member of the same org
    return match.organization_id == getattr(user, "organization_id", None)
