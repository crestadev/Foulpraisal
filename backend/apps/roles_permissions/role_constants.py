"""
V1 Role Constants — single source of truth for role names and permission mappings.

Final V1 roles:
  1. Public User      — no login, read-only public web
  2. System Owner     — full platform admin
  3. Org Admin        — full org management
  4. Team Manager     — assigned-team administration only
  5. Match Official   — live session operator (DB name: referee)
  6. Analyst          — post-match review + AI analysis
"""

# ── V1 Role Names ─────────────────────────────────────────────────────
SYSTEM_OWNER = "system_owner"
ORG_ADMIN = "org_admin"
TEAM_MANAGER = "team_manager"
MATCH_OFFICIAL = "referee"       # DB name stays "referee" for migration safety
REFEREE = MATCH_OFFICIAL         # Legacy alias — use MATCH_OFFICIAL in new code
ANALYST = "analyst"

V1_ROLES = {SYSTEM_OWNER, ORG_ADMIN, TEAM_MANAGER, MATCH_OFFICIAL, ANALYST}

# Legacy name mapping (old names → new names)
LEGACY_ROLE_MAP = {
    "admin": ORG_ADMIN,
    "referee": MATCH_OFFICIAL,
    "coach": ANALYST,            # coach demoted to analyst in V1
    "analyst": ANALYST,
}

# ── V1 Permissions ────────────────────────────────────────────────────

ALL_PERMISSIONS = [
    # Dashboard
    ("dashboard.view", "View Dashboard"),
    # Matches
    ("matches.view", "View Matches"),
    ("matches.create", "Create Matches"),
    ("matches.update", "Update Matches"),
    ("matches.publish", "Publish / Unpublish Matches"),
    ("matches.archive", "Archive Matches"),
    ("matches.delete", "Delete Matches"),
    # Teams
    ("teams.view", "View Teams"),
    ("teams.manage", "Manage Teams (all in org)"),
    ("teams.manage_assigned", "Manage Assigned Teams Only"),
    ("teams.delete", "Delete Teams"),
    # Analysis / AI
    ("analysis.run", "Run Analysis"),
    ("analysis.view", "View Analysis Results"),
    # Incidents / Foul Review
    ("incidents.view", "View Incidents"),
    ("incidents.review", "Review Incidents"),
    ("incidents.override", "Override Incident Decisions"),
    # Live Mode
    ("live.view", "View Live Sessions"),
    ("live.operate", "Operate Live Sessions"),
    ("live.manage", "Manage Live Sessions"),
    ("live.events", "Add Live Match Events"),
    ("live.review", "Review Live Incidents"),
    # Reports
    ("reports.view", "View Reports"),
    ("reports.export", "Export Reports"),
    # Members / Org Management
    ("members.view", "View Members"),
    ("members.invite", "Invite Members"),
    ("members.update_role", "Update Member Roles"),
    # Subscription
    ("subscription.view", "View Subscription"),
    ("subscription.manage", "Manage Subscription"),
    # Settings
    ("settings.manage", "Manage Organization Settings"),
    # Owner-only (platform)
    ("owner.platform.view", "View Owner Platform"),
    ("owner.billing.manage", "Manage Owner Billing"),
]

# ── Role → Permission Mappings ────────────────────────────────────────

ROLE_PERMISSIONS = {
    SYSTEM_OWNER: [p[0] for p in ALL_PERMISSIONS],  # everything

    ORG_ADMIN: [
        "dashboard.view",
        "matches.view", "matches.create", "matches.update", "matches.publish",
        "matches.archive", "matches.delete",
        "teams.view", "teams.manage", "teams.delete",
        "analysis.run", "analysis.view",
        "incidents.view", "incidents.review", "incidents.override",
        "live.view", "live.operate", "live.manage", "live.events", "live.review",
        "reports.view", "reports.export",
        "members.view", "members.invite", "members.update_role",
        "subscription.view", "subscription.manage",
        "settings.manage",
    ],

    TEAM_MANAGER: [
        "dashboard.view",
        "matches.view",
        "teams.view", "teams.manage_assigned",
        "reports.view",
    ],

    MATCH_OFFICIAL: [
        "dashboard.view",
        "matches.view",
        "teams.view",
        "incidents.view", "incidents.review",
        "live.view", "live.operate", "live.events", "live.review",
        "reports.view",
    ],

    ANALYST: [
        "dashboard.view",
        "matches.view",
        "teams.view",
        "analysis.run", "analysis.view",
        "incidents.view", "incidents.review",
        "live.view", "live.review",
        "reports.view", "reports.export",
        "subscription.view",
    ],
}

# ── Role Display Metadata ─────────────────────────────────────────────

ROLE_DISPLAY = {
    SYSTEM_OWNER: {
        "display_name": "System Owner",
        "description": "Global system administrator with full platform access.",
        "is_system_role": True,
    },
    ORG_ADMIN: {
        "display_name": "Organization Admin",
        "description": "Organization administrator with full org and live management access.",
        "is_system_role": False,
    },
    TEAM_MANAGER: {
        "display_name": "Team Manager",
        "description": "Manages assigned teams — profile, logo, roster, and views team-related matches.",
        "is_system_role": False,
    },
    MATCH_OFFICIAL: {
        "display_name": "Match Official",
        "description": "Operational live match user — runs live sessions, flags incidents, adds official match events.",
        "is_system_role": False,
    },
    ANALYST: {
        "display_name": "Analyst",
        "description": "Post-match review & AI-assisted analysis — foul review, trim review, post-live review.",
        "is_system_role": False,
    },
}

# ── Roles that can be assigned by Org Admin ───────────────────────────
ASSIGNABLE_ROLES = [ORG_ADMIN, TEAM_MANAGER, MATCH_OFFICIAL, ANALYST]
