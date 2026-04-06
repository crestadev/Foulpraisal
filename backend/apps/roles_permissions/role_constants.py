"""
V2 Role Constants — single source of truth for role names, scoped permissions,
workflow states, and role-permission mappings.

Platform role:
  system_owner — platform-level only, tenant/subscription/global management

Organization roles:
  org_admin           — full org management, members, teams, settings, publishing
  competition_manager — match scheduling, analyst/official assignments, operational workflow
  team_manager        — assigned teams only: roster, staff, team profile, team-related reports
  analyst             — assigned match analysis/review, reports, no live control
  referee             — assigned match live events, official incidents, official match sheet

Public:
  public_viewer       — published data only, no internal access (handled by AllowAny)
"""

# ── Role Name Constants ───────────────────────────────────────────────
SYSTEM_OWNER = "system_owner"
ORG_ADMIN = "org_admin"
COMPETITION_MANAGER = "competition_manager"
TEAM_MANAGER = "team_manager"
REFEREE = "referee"
ANALYST = "analyst"

ALL_ROLES = {SYSTEM_OWNER, ORG_ADMIN, COMPETITION_MANAGER, TEAM_MANAGER, REFEREE, ANALYST}
ORG_ROLES = {ORG_ADMIN, COMPETITION_MANAGER, TEAM_MANAGER, REFEREE, ANALYST}



# ── Workflow States ───────────────────────────────────────────────────
WORKFLOW_DRAFT = "draft"
WORKFLOW_SCHEDULED = "scheduled"
WORKFLOW_LIVE = "live"
WORKFLOW_REVIEW = "review"
WORKFLOW_FINALIZED = "finalized"
WORKFLOW_PUBLISHED = "published"
WORKFLOW_CANCELLED = "cancelled"

WORKFLOW_STATES = [
    (WORKFLOW_DRAFT, "Draft"),
    (WORKFLOW_SCHEDULED, "Scheduled"),
    (WORKFLOW_LIVE, "Live"),
    (WORKFLOW_REVIEW, "Review"),
    (WORKFLOW_FINALIZED, "Finalized"),
    (WORKFLOW_PUBLISHED, "Published"),
    (WORKFLOW_CANCELLED, "Cancelled"),
]

WORKFLOW_STATE_SET = {s[0] for s in WORKFLOW_STATES}

# Valid workflow transitions
WORKFLOW_TRANSITIONS = {
    WORKFLOW_DRAFT: [WORKFLOW_SCHEDULED, WORKFLOW_LIVE, WORKFLOW_CANCELLED],
    WORKFLOW_SCHEDULED: [WORKFLOW_DRAFT, WORKFLOW_LIVE, WORKFLOW_CANCELLED],
    WORKFLOW_LIVE: [WORKFLOW_REVIEW],
    WORKFLOW_REVIEW: [WORKFLOW_FINALIZED],
    WORKFLOW_FINALIZED: [WORKFLOW_PUBLISHED, WORKFLOW_REVIEW],  # allow re-review
    WORKFLOW_PUBLISHED: [WORKFLOW_FINALIZED],  # allow unpublish
    WORKFLOW_CANCELLED: [],  # terminal state — no transitions out
}

# ── Scoped Permissions ────────────────────────────────────────────────
# Format:  (codename, display_name)
# Scope suffixes:  :any, :assigned, :team_related, :assigned_match

ALL_PERMISSIONS = [
    # Dashboard
    ("dashboard.view", "View Dashboard"),

    # Matches — scoped
    ("matches.view:any", "View All Matches"),
    ("matches.view:assigned", "View Assigned Matches"),
    ("matches.view:team_related", "View Team-Related Matches"),
    ("matches.create:any", "Create Matches"),
    ("matches.update:any", "Update Any Match"),
    ("matches.update:assigned", "Update Assigned Matches"),
    ("matches.delete:any", "Delete Matches"),
    ("matches.archive:any", "Archive Matches"),
    ("matches.schedule:any", "Schedule Matches"),

    # Publish — only after finalized
    ("publish.manage:any", "Publish / Unpublish Matches"),

    # Teams — scoped
    ("teams.view:any", "View All Teams"),
    ("teams.manage:any", "Manage All Teams"),
    ("teams.manage:assigned", "Manage Assigned Teams"),
    ("teams.delete:any", "Delete Teams"),

    # Analysis / AI — scoped
    ("analysis.run:any", "Run Analysis on Any Match"),
    ("analysis.run:assigned", "Run Analysis on Assigned Matches"),
    ("analysis.view:any", "View All Analysis Results"),
    ("analysis.view:assigned", "View Assigned Analysis Results"),

    # Incidents / Foul Review — scoped
    ("incidents.view:any", "View All Incidents"),
    ("incidents.view:assigned", "View Incidents for Assigned Matches"),
    ("incidents.review:any", "Review Any Incident"),
    ("incidents.review:assigned", "Review Incidents for Assigned Matches"),
    ("incidents.override:any", "Override Incident Decisions"),

    # Live Mode — scoped
    ("live.view:any", "View All Live Sessions"),
    ("live.view:assigned_match", "View Live for Assigned Match"),
    ("live.operate:any", "Operate Any Live Session"),
    ("live.operate:assigned_match", "Operate Live for Assigned Match"),
    ("live.manage:any", "Manage All Live Sessions"),
    ("live.events:any", "Add Match Events to Any Live"),
    ("live.events:assigned_match", "Add Events to Assigned Match Live"),
    ("live.review:any", "Review Any Live Incidents"),
    ("live.review:assigned", "Review Assigned Match Incidents"),

    # Reports — scoped
    ("reports.view:any", "View All Reports"),
    ("reports.view:assigned", "View Assigned Reports"),
    ("reports.view:team_related", "View Team-Related Reports"),
    ("reports.export:any", "Export All Reports"),
    ("reports.export:assigned", "Export Assigned Reports"),

    # Official match sheet
    ("official_sheet.view:assigned_match", "View Official Sheet for Assigned Match"),
    ("official_sheet.finalize:assigned_match", "Finalize Official Sheet for Assigned Match"),

    # Members / Org Management
    ("members.view:any", "View All Members"),
    ("members.invite:any", "Invite Members"),
    ("members.update_role:any", "Update Member Roles"),
    ("members.assign:any", "Assign Members to Teams/Matches"),

    # Assignments — competition manager operational
    ("assignments.manage:any", "Manage All Assignments"),

    # Subscription
    ("subscription.view:any", "View Subscription"),
    ("subscription.manage:any", "Manage Subscription"),

    # Settings
    ("settings.manage:any", "Manage Organization Settings"),

    # Owner-only (platform)
    ("owner.platform.view", "View Owner Platform"),
    ("owner.billing.manage", "Manage Owner Billing"),
]

# ── Role → Scoped Permission Mappings ─────────────────────────────────

ROLE_PERMISSIONS = {
    SYSTEM_OWNER: [p[0] for p in ALL_PERMISSIONS],

    ORG_ADMIN: [
        "dashboard.view",
        "matches.view:any", "matches.create:any", "matches.update:any",
        "matches.delete:any", "matches.archive:any", "matches.schedule:any",
        "publish.manage:any",
        "teams.view:any", "teams.manage:any", "teams.delete:any",
        "analysis.run:any", "analysis.view:any",
        "incidents.view:any", "incidents.review:any", "incidents.override:any",
        "live.view:any", "live.operate:any", "live.manage:any",
        "live.events:any", "live.review:any",
        "reports.view:any", "reports.export:any",
        "members.view:any", "members.invite:any", "members.update_role:any",
        "members.assign:any",
        "assignments.manage:any",
        "subscription.view:any", "subscription.manage:any",
        "settings.manage:any",
    ],

    COMPETITION_MANAGER: [
        "dashboard.view",
        "matches.view:any", "matches.create:any", "matches.update:any",
        "matches.delete:any", "matches.schedule:any",
        "teams.view:any",
        "analysis.view:any",
        "incidents.view:any",
        "live.view:any", "live.operate:any", "live.events:any",
        "reports.view:any",
        "members.view:any",
        "assignments.manage:any",
    ],

    TEAM_MANAGER: [
        "dashboard.view",
        "matches.view:team_related",
        "teams.view:any", "teams.manage:assigned",
        "reports.view:team_related",
    ],

    REFEREE: [
        "dashboard.view",
        "matches.view:assigned",
        "teams.view:any",
        "incidents.view:assigned", "incidents.review:assigned",
        "live.view:assigned_match", "live.operate:assigned_match",
        "live.events:assigned_match", "live.review:assigned",
        "reports.view:assigned",
        "official_sheet.view:assigned_match",
        "official_sheet.finalize:assigned_match",
    ],

    ANALYST: [
        "dashboard.view",
        "matches.view:assigned", "matches.delete:any",
        "teams.view:any",
        "analysis.run:assigned", "analysis.view:assigned",
        "incidents.view:assigned", "incidents.review:assigned",
        "live.view:assigned_match", "live.review:assigned",
        "reports.view:assigned", "reports.export:assigned",
    ],
}

# ── Role Display Metadata ─────────────────────────────────────────────

ROLE_DISPLAY = {
    SYSTEM_OWNER: {
        "display_name": "System Owner",
        "description": "Global platform administrator — tenant, subscription, and system management.",
        "is_system_role": True,
    },
    ORG_ADMIN: {
        "display_name": "Organization Admin",
        "description": "Full org management — members, teams, settings, publishing, high-level oversight.",
        "is_system_role": False,
    },
    COMPETITION_MANAGER: {
        "display_name": "Competition Manager",
        "description": "Match operations — scheduling, team/official/analyst assignments, operational workflow.",
        "is_system_role": False,
    },
    TEAM_MANAGER: {
        "display_name": "Team Manager",
        "description": "Assigned team administration — roster, staff, team profile, team-related reports.",
        "is_system_role": False,
    },
    REFEREE: {
        "display_name": "Referee",
        "description": "Assigned match live events, official incidents, notes, official match sheet handling.",
        "is_system_role": False,
    },
    ANALYST: {
        "display_name": "Analyst",
        "description": "Assigned match analysis/review — uploads, AI review, internal reports.",
        "is_system_role": False,
    },
}

# ── Roles assignable by Org Admin ─────────────────────────────────────
ASSIGNABLE_ROLES = [ORG_ADMIN, COMPETITION_MANAGER, TEAM_MANAGER, REFEREE, ANALYST]
