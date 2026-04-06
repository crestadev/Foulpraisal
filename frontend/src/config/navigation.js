/**
 * Role-specific navigation configurations.
 * Each role gets a completely different shell — not hidden items from a shared list.
 *
 * Structure: section label → array of nav items.
 * Each item: { to, label, icon (lucide name string), badge? }
 */
import { ROLES } from "./roles";

// ── Org Admin: Organization governance ──────────────────────────────
export const ORG_ADMIN_NAV = {
  role: ROLES.ORG_ADMIN,
  shellLabel: "Organization",
  sections: [
    {
      label: null,
      items: [
        { to: "/app/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/fixtures/create", label: "Create Fixture", icon: "CalendarPlus" },
        { to: "/app/matches", label: "All Matches", icon: "Film" },
        { to: "/app/assignments", label: "Assignments", icon: "UserCheck" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/live-mode", label: "Live Control", icon: "Radio" },
        { to: "/app/watch-live", label: "Watch Live", icon: "MonitorPlay" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/teams", label: "Teams", icon: "UsersRound" },
        { to: "/app/publish", label: "Publishing", icon: "Globe" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/members", label: "Members", icon: "UserPlus" },
        { to: "/app/subscription", label: "Subscription", icon: "CreditCard" },
        { to: "/app/support-inbox", label: "Support Inbox", icon: "Inbox" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/contact", label: "Contact Us", icon: "Mail" },
        { to: "/app/settings", label: "Settings", icon: "Settings" },
      ],
    },
  ],
};

// ── Competition Manager: Match operations ───────────────────────────
export const COMPETITION_MANAGER_NAV = {
  role: ROLES.COMPETITION_MANAGER,
  shellLabel: "Operations",
  sections: [
    {
      label: null,
      items: [
        { to: "/app/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
        { to: "/app/fixtures/create", label: "Create Fixture", icon: "CalendarPlus" },
        { to: "/app/matches", label: "Fixtures", icon: "Calendar" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/assignments", label: "Assignments", icon: "UserCheck" },
        { to: "/app/teams", label: "Teams Directory", icon: "UsersRound" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/watch-live", label: "Watch Live", icon: "MonitorPlay" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/contact", label: "Contact Us", icon: "Mail" },
        { to: "/app/settings", label: "Settings", icon: "Settings" },
      ],
    },
  ],
};

// ── Team Manager: Assigned team operations ──────────────────────────
export const TEAM_MANAGER_NAV = {
  role: ROLES.TEAM_MANAGER,
  shellLabel: "My Teams",
  sections: [
    {
      label: null,
      items: [
        { to: "/app/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
        { to: "/app/teams", label: "My Teams", icon: "UsersRound" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/matches", label: "Team Schedule", icon: "Calendar" },
        { to: "/app/watch-live", label: "Watch Live", icon: "MonitorPlay" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/contact", label: "Contact Us", icon: "Mail" },
        { to: "/app/settings", label: "Settings", icon: "Settings" },
      ],
    },
  ],
};

// ── Analyst: Analysis & review ──────────────────────────────────────
export const ANALYST_NAV = {
  role: ROLES.ANALYST,
  shellLabel: "Analysis",
  sections: [
    {
      label: null,
      items: [
        { to: "/app/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
        { to: "/app/my-matches", label: "Assigned Fixtures", icon: "Calendar" },
        { to: "/app/matches", label: "Matches", icon: "Film" },
        { to: "/app/teams", label: "Teams", icon: "UsersRound" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/watch-live", label: "Watch Live", icon: "MonitorPlay" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/contact", label: "Contact Us", icon: "Mail" },
        { to: "/app/settings", label: "Settings", icon: "Settings" },
      ],
    },
  ],
};

// ── Referee: Live control & officiating ──────────────────────
export const REFEREE_NAV = {
  role: ROLES.REFEREE,
  shellLabel: "Officiating",
  sections: [
    {
      label: null,
      items: [
        { to: "/app/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/my-matches", label: "Assigned Fixtures", icon: "Calendar" },
        { to: "/app/live-mode", label: "My Sessions", icon: "Radio" },
        { to: "/app/watch-live", label: "Watch Live", icon: "MonitorPlay" },
      ],
    },
    {
      label: null,
      items: [
        { to: "/app/contact", label: "Contact Us", icon: "Mail" },
        { to: "/app/settings", label: "Settings", icon: "Settings" },
      ],
    },
  ],
};

/** Lookup: role → navigation config */
export const ROLE_NAV_MAP = {
  [ROLES.ORG_ADMIN]: ORG_ADMIN_NAV,
  [ROLES.COMPETITION_MANAGER]: COMPETITION_MANAGER_NAV,
  [ROLES.TEAM_MANAGER]: TEAM_MANAGER_NAV,
  [ROLES.REFEREE]: REFEREE_NAV,
  [ROLES.ANALYST]: ANALYST_NAV,
};

/** Get the nav config for a role, fallback to org_admin */
export function getNavForRole(roleName) {
  return ROLE_NAV_MAP[roleName] || ORG_ADMIN_NAV;
}
