"""
V1 Role Constants — single source of truth for role names and permission mappings.
Do NOT add roles beyond V1 here. V2 roles (team_manager, coach, scout, viewer, etc.)
will be added in a separate migration later.
"""

# ── V1 Role Names ─────────────────────────────────────────────────────
SYSTEM_OWNER = "system_owner"
ORG_ADMIN = "org_admin"
REFEREE = "referee"
ANALYST = "analyst"

V1_ROLES = {SYSTEM_OWNER, ORG_ADMIN, REFEREE, ANALYST}

# Legacy name mapping (old names → new names)
LEGACY_ROLE_MAP = {
    "admin": ORG_ADMIN,
    "referee": REFEREE,
    "coach": ANALYST,       # coach demoted to analyst in V1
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
    # Teams
    ("teams.view", "View Teams"),
    ("teams.manage", "Manage Teams"),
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
        "matches.view", "matches.create", "matches.update", "matches.publish", "matches.archive",
        "teams.view", "teams.manage",
        "analysis.run", "analysis.view",
        "incidents.view", "incidents.review", "incidents.override",
        "live.view", "live.operate", "live.manage", "live.events", "live.review",
        "reports.view", "reports.export",
        "members.view", "members.invite", "members.update_role",
        "subscription.view", "subscription.manage",
        "settings.manage",
    ],

    REFEREE: [
        "dashboard.view",
        "matches.view",
        "teams.view", "teams.manage",
        "incidents.view", "incidents.review",
        "live.view", "live.operate", "live.events", "live.review",
        "reports.view",
    ],

    ANALYST: [
        "dashboard.view",
        "matches.view", "matches.create", "matches.update",
        "teams.view", "teams.manage",
        "analysis.run", "analysis.view",
        "incidents.view", "incidents.review",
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
    REFEREE: {
        "display_name": "Referee",
        "description": "Operational live match user — runs live sessions, flags incidents, adds events.",
        "is_system_role": False,
    },
    ANALYST: {
        "display_name": "Analyst",
        "description": "Post-match review and AI-assisted analysis user.",
        "is_system_role": False,
    },
}

# ── Roles that can be assigned by Org Admin ───────────────────────────
ASSIGNABLE_ROLES = [ORG_ADMIN, REFEREE, ANALYST]
