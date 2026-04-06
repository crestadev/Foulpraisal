"""
V2 Centralized permission service — role + scope + workflow state checks.

Every access check should go through this module. Views import these helpers
instead of scattering inline permission logic.

Permission model:  permission = role + scope + workflow_state
"""
from .role_constants import (
    SYSTEM_OWNER, ORG_ADMIN, COMPETITION_MANAGER, TEAM_MANAGER,
    REFEREE, ANALYST,
    WORKFLOW_DRAFT, WORKFLOW_SCHEDULED, WORKFLOW_LIVE,
    WORKFLOW_REVIEW, WORKFLOW_FINALIZED, WORKFLOW_PUBLISHED,
    WORKFLOW_TRANSITIONS,
)


# ══════════════════════════════════════════════════════════════════════
# ROLE RESOLUTION
# ══════════════════════════════════════════════════════════════════════

def get_role_name(user):
    """Return the role name string for a user."""
    if not user or not user.is_authenticated:
        return None
    if getattr(user, "is_system_owner", False):
        return SYSTEM_OWNER
    try:
        return user.user_role.role.name
    except Exception:
        return getattr(user, "role", None)


def is_system_owner(user):
    return getattr(user, "is_system_owner", False)


def is_org_admin(user):
    return get_role_name(user) == ORG_ADMIN


def is_competition_manager(user):
    return get_role_name(user) == COMPETITION_MANAGER


def is_team_manager(user):
    return get_role_name(user) == TEAM_MANAGER


def is_referee(user):
    return get_role_name(user) == REFEREE


def is_analyst(user):
    return get_role_name(user) == ANALYST


# ══════════════════════════════════════════════════════════════════════
# ORG SCOPING
# ══════════════════════════════════════════════════════════════════════

def _same_org(user, entity):
    """Check if user's org matches entity's organization_id."""
    org = getattr(user, "organization_id", None)
    return org is not None and getattr(entity, "organization_id", None) == org


# ══════════════════════════════════════════════════════════════════════
# ASSIGNMENT CHECKS (scope enforcement)
# ══════════════════════════════════════════════════════════════════════

def is_assigned_to_match(user, match):
    """Check if user has any assignment (analyst or referee) to this match."""
    from .models import AnalystAssignment, RefereeAssignment
    role = get_role_name(user)
    if role == ANALYST:
        return AnalystAssignment.objects.filter(user=user, match=match).exists()
    if role == REFEREE:
        return RefereeAssignment.objects.filter(user=user, match=match).exists()
    return False


def get_assigned_match_ids(user):
    """Return set of match IDs assigned to user (analyst or referee)."""
    from .models import AnalystAssignment, RefereeAssignment
    role = get_role_name(user)
    if role == ANALYST:
        return set(AnalystAssignment.objects.filter(user=user).values_list("match_id", flat=True))
    if role == REFEREE:
        return set(RefereeAssignment.objects.filter(user=user).values_list("match_id", flat=True))
    return set()


def get_managed_team_ids(user):
    """Return set of team IDs this user is assigned to manage. None = unrestricted."""
    role = get_role_name(user)
    if role in (SYSTEM_OWNER, ORG_ADMIN, COMPETITION_MANAGER):
        return None  # unrestricted
    if role == TEAM_MANAGER:
        from .models import TeamManagerAssignment
        return set(TeamManagerAssignment.objects.filter(user=user).values_list("team_id", flat=True))
    return set()  # other roles have no team management


def is_match_team_related(user, match):
    """Check if match involves any of user's managed teams."""
    team_ids = get_managed_team_ids(user)
    if team_ids is None:
        return True  # unrestricted
    if not team_ids:
        return False
    from apps.matches.models import MatchTeamAssignment
    return MatchTeamAssignment.objects.filter(
        match=match, team_id__in=team_ids
    ).exists()


# ══════════════════════════════════════════════════════════════════════
# WORKFLOW STATE CHECKS
# ══════════════════════════════════════════════════════════════════════

def get_match_workflow(match):
    """Return the workflow_state of a match."""
    return getattr(match, "workflow_state", WORKFLOW_DRAFT)


def can_transition_workflow(match, target_state):
    """Check if transition from current state to target is valid."""
    current = get_match_workflow(match)
    allowed = WORKFLOW_TRANSITIONS.get(current, [])
    return target_state in allowed


def is_match_editable(match):
    """A match is editable only in draft or scheduled states."""
    return get_match_workflow(match) in (WORKFLOW_DRAFT, WORKFLOW_SCHEDULED)


def is_match_in_review(match):
    return get_match_workflow(match) == WORKFLOW_REVIEW


def is_match_finalized(match):
    wf = get_match_workflow(match)
    return wf in (WORKFLOW_FINALIZED, WORKFLOW_PUBLISHED)


def is_match_live(match):
    return get_match_workflow(match) == WORKFLOW_LIVE


# ══════════════════════════════════════════════════════════════════════
# MATCH ACCESS (role + scope + workflow)
# ══════════════════════════════════════════════════════════════════════

def can_view_match(user, match):
    """Check if user can view a match based on role, scope, and org."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    role = get_role_name(user)
    if role in (ORG_ADMIN, COMPETITION_MANAGER):
        return True  # :any scope
    if role == TEAM_MANAGER:
        return is_match_team_related(user, match)
    if role in (ANALYST, REFEREE):
        return is_assigned_to_match(user, match)
    return False


# Backward compat alias
can_access_match = can_view_match


def can_create_match(user):
    """Org Admin or Competition Manager can create matches."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, COMPETITION_MANAGER)


def can_update_match(user, match):
    """Check if user can update a match (role + scope + workflow)."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    role = get_role_name(user)
    if role == ORG_ADMIN:
        return True
    if role == COMPETITION_MANAGER:
        return is_match_editable(match)
    if role == ANALYST and is_assigned_to_match(user, match):
        return get_match_workflow(match) == WORKFLOW_REVIEW
    return False


def can_schedule_match(user, match):
    """Only Org Admin / Competition Manager can schedule, and only in draft/scheduled."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    role = get_role_name(user)
    if role not in (ORG_ADMIN, COMPETITION_MANAGER):
        return False
    return get_match_workflow(match) in (WORKFLOW_DRAFT, WORKFLOW_SCHEDULED)


# ══════════════════════════════════════════════════════════════════════
# LIVE MODE (role + scope + workflow)
# ══════════════════════════════════════════════════════════════════════

def can_view_live(user):
    """Who can view live sessions."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    return role in (ORG_ADMIN, COMPETITION_MANAGER, REFEREE, ANALYST)


def can_operate_live(user):
    """Who can start/stop/operate live sessions."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, COMPETITION_MANAGER, REFEREE)


def can_operate_live_for_match(user, match):
    """Check if user can operate live for a specific match."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    role = get_role_name(user)
    if role in (ORG_ADMIN, COMPETITION_MANAGER):
        return True
    if role == REFEREE:
        return is_assigned_to_match(user, match)
    return False


def can_manage_live(user):
    """Only Org Admin can manage (delete/configure) all live sessions."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_add_live_events(user, match=None):
    """Who can add match events during live."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    if role in (ORG_ADMIN, COMPETITION_MANAGER):
        return True
    if role == REFEREE:
        if match:
            return is_assigned_to_match(user, match)
        return True
    return False


def can_review_live_incidents(user, match=None):
    """Who can review live incidents."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    if role in (ORG_ADMIN, COMPETITION_MANAGER):
        return True
    if role in (REFEREE, ANALYST):
        if match:
            return is_assigned_to_match(user, match)
        return True
    return False


def can_review_incidents(user, match=None):
    """Who can review foul incidents."""
    return can_review_live_incidents(user, match)


# ══════════════════════════════════════════════════════════════════════
# PUBLICATION (workflow gating)
# ══════════════════════════════════════════════════════════════════════

def can_publish_match(user, match=None):
    """Org Admin or Competition Manager (same org) can change match visibility.
    NOTE: CM is restricted to private/org_only only — enforced in the view layer."""
    if is_system_owner(user):
        return True
    if not (is_org_admin(user) or is_competition_manager(user)):
        return False
    if match and not _same_org(user, match):
        return False
    return True


def can_finalize_match(user, match):
    """Only Org Admin can finalize, and only from review state."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    if not is_org_admin(user):
        return False
    return get_match_workflow(match) == WORKFLOW_REVIEW


# ══════════════════════════════════════════════════════════════════════
# MEMBERS / SUBSCRIPTION / SETTINGS
# ══════════════════════════════════════════════════════════════════════

def can_manage_members(user):
    """Only Org Admin can manage members."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_manage_assignments(user):
    """Org Admin or Competition Manager can manage assignments."""
    if is_system_owner(user):
        return True
    return get_role_name(user) in (ORG_ADMIN, COMPETITION_MANAGER)


def can_manage_subscription(user):
    """Only Org Admin can manage subscription."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


# ══════════════════════════════════════════════════════════════════════
# TEAM ACCESS (role + scope)
# ══════════════════════════════════════════════════════════════════════

def can_manage_team(user, team):
    """Check if user can edit a specific team."""
    if is_system_owner(user):
        return True
    if not _same_org(user, team):
        return False
    if is_org_admin(user):
        return True
    if is_team_manager(user):
        from .models import TeamManagerAssignment
        return TeamManagerAssignment.objects.filter(user=user, team=team).exists()
    return False


def can_create_team(user):
    """Only Org Admin can create teams."""
    if is_system_owner(user):
        return True
    return is_org_admin(user)


def can_delete_team(user, team):
    """Only Org Admin can delete teams in their org."""
    if is_system_owner(user):
        return True
    if not _same_org(user, team):
        return False
    return is_org_admin(user)


# ══════════════════════════════════════════════════════════════════════
# DELETE / ARCHIVE POLICY
# ══════════════════════════════════════════════════════════════════════

def can_archive_match(user, match):
    """Org Admin can archive any match in their org."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    return is_org_admin(user)


def can_hard_delete_temporary(user, match):
    """
    Org Admin can hard-delete any non-finalized match.
    CM can hard-delete own draft matches only.
    Analyst can hard-delete own draft matches only.
    Finalized/published records CANNOT be hard-deleted except by system owner.
    """
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    if is_org_admin(user):
        return True
    wf = get_match_workflow(match)
    is_draft = wf == WORKFLOW_DRAFT
    is_own = getattr(match, "uploaded_by_id", None) == getattr(user, "id", None)
    if is_competition_manager(user) and is_draft and is_own:
        return True
    if is_analyst(user) and is_draft and is_own:
        return True
    return False


def can_hard_delete_any(user):
    """Only System Owner can hard-delete any record unconditionally."""
    return is_system_owner(user)


def can_delete_live_session(user, session):
    """Org Admin can delete a live session only if temporary (not imported)."""
    if is_system_owner(user):
        return True
    if not _same_org(user, session):
        return False
    if not is_org_admin(user):
        return False
    try:
        match = session.match
        if match and match.imported_from_live_at:
            return False
    except Exception:
        pass
    return True


def can_delete_live_incident(user, incident):
    """Role-based incident deletion rules."""
    if is_system_owner(user):
        return True
    session = incident.live_session
    if not _same_org(user, session):
        return False

    if is_referee(user):
        return incident.status in ("captured", "uploading")

    if is_analyst(user):
        if incident.final_decision != "pending":
            return False
        return incident.status in ("captured", "uploading", "failed")

    if is_org_admin(user):
        if incident.match_foul_records.exists():
            return False
        return True

    return False


# ══════════════════════════════════════════════════════════════════════
# VISIBILITY
# ══════════════════════════════════════════════════════════════════════

def is_match_visible_to_public(match):
    """Check if match is visible to public."""
    return getattr(match, "visibility", "org_only") == "public"


def is_match_visible_to_user(user, match):
    """Check if match is visible to a specific user."""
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
    return can_view_match(user, match)


# ══════════════════════════════════════════════════════════════════════
# OFFICIAL MATCH SHEET
# ══════════════════════════════════════════════════════════════════════

def can_finalize_official_sheet(user, match):
    """Match official can finalize sheet only for assigned live/review matches."""
    if is_system_owner(user):
        return True
    if not _same_org(user, match):
        return False
    role = get_role_name(user)
    if role == REFEREE:
        if not is_assigned_to_match(user, match):
            return False
        return get_match_workflow(match) in (WORKFLOW_LIVE, WORKFLOW_REVIEW)
    if role == ORG_ADMIN:
        return True
    return False


# ══════════════════════════════════════════════════════════════════════
# ANALYSIS ACCESS (role + scope + workflow)
# ══════════════════════════════════════════════════════════════════════

def can_run_analysis(user, match=None):
    """Who can run analysis."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    if role == ORG_ADMIN:
        return True
    if role == ANALYST and match:
        return is_assigned_to_match(user, match)
    return False


def can_view_analysis(user, match=None):
    """Who can view analysis results."""
    if is_system_owner(user):
        return True
    role = get_role_name(user)
    if role in (ORG_ADMIN, COMPETITION_MANAGER):
        return True
    if role == ANALYST and match:
        return is_assigned_to_match(user, match)
    return False
