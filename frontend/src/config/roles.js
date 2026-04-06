/**
 * V2 RBAC Role Constants — single source of truth for the frontend.
 *
 * Must stay in sync with backend/apps/roles_permissions/role_constants.py.
 */

// ── Role names ──────────────────────────────────────────────────────

export const ROLES = {
  SYSTEM_OWNER: "system_owner",
  ORG_ADMIN: "org_admin",
  COMPETITION_MANAGER: "competition_manager",
  TEAM_MANAGER: "team_manager",
  REFEREE: "referee",
  ANALYST: "analyst",
};

/** All org-level roles (excluding system_owner which is platform-level). */
export const ORG_ROLES = [
  ROLES.ORG_ADMIN,
  ROLES.COMPETITION_MANAGER,
  ROLES.TEAM_MANAGER,
  ROLES.REFEREE,
  ROLES.ANALYST,
];

/** Roles that have unrestricted access to all org matches. */
export const UNRESTRICTED_ROLES = [ROLES.ORG_ADMIN, ROLES.COMPETITION_MANAGER];

/** Roles whose match access is assignment-based. */
export const ASSIGNMENT_ROLES = [ROLES.ANALYST, ROLES.REFEREE];

// ── Display config ──────────────────────────────────────────────────

export const ROLE_LABELS = {
  [ROLES.SYSTEM_OWNER]: "System Owner",
  [ROLES.ORG_ADMIN]: "Organization Admin",
  [ROLES.COMPETITION_MANAGER]: "Competition Manager",
  [ROLES.TEAM_MANAGER]: "Team Manager",
  [ROLES.REFEREE]: "Referee",
  [ROLES.ANALYST]: "Analyst",
};

export const ROLE_COLORS = {
  [ROLES.ORG_ADMIN]: "bg-purple-500/20 text-purple-300",
  [ROLES.COMPETITION_MANAGER]: "bg-orange-500/20 text-orange-300",
  [ROLES.TEAM_MANAGER]: "bg-teal-500/20 text-teal-300",
  [ROLES.REFEREE]: "bg-emerald-500/20 text-emerald-300",
  [ROLES.ANALYST]: "bg-blue-500/20 text-blue-300",
};

// ── Workflow states ─────────────────────────────────────────────────

export const WORKFLOW_STATES = {
  DRAFT: "draft",
  SCHEDULED: "scheduled",
  LIVE: "live",
  REVIEW: "review",
  FINALIZED: "finalized",
  PUBLISHED: "published",
};

export const WORKFLOW_LABELS = {
  [WORKFLOW_STATES.DRAFT]: "Draft",
  [WORKFLOW_STATES.SCHEDULED]: "Scheduled",
  [WORKFLOW_STATES.LIVE]: "Live",
  [WORKFLOW_STATES.REVIEW]: "Under Review",
  [WORKFLOW_STATES.FINALIZED]: "Finalized",
  [WORKFLOW_STATES.PUBLISHED]: "Published",
};


