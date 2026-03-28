"""
Seed roles, permissions, plans, and plan features.
Run: python manage.py seed_rbac
"""
from django.core.management.base import BaseCommand
from apps.roles_permissions.models import Permission, Role, RolePermission
from apps.subscriptions.models import Plan, PlanFeature, PlanFeatureMapping


# ─── Permission definitions ──────────────────────────────────────────
PERMISSIONS = [
    ("dashboard.view", "View Dashboard"),
    ("matches.view", "View Matches"),
    ("matches.create", "Create Matches"),
    ("matches.update", "Update Matches"),
    ("teams.view", "View Teams"),
    ("teams.manage", "Manage Teams"),
    ("analysis.run", "Run Analysis"),
    ("analysis.view", "View Analysis Results"),
    ("incidents.view", "View Incidents"),
    ("incidents.review", "Review Incidents"),
    ("incidents.override", "Override Incident Decisions"),
    ("reports.view", "View Reports"),
    ("reports.export", "Export Reports"),
    ("members.view", "View Members"),
    ("members.invite", "Invite Members"),
    ("members.update_role", "Update Member Roles"),
    ("subscription.view", "View Subscription"),
    ("subscription.manage", "Manage Subscription"),
    ("settings.manage", "Manage Organization Settings"),
    ("owner.platform.view", "View Owner Platform"),
    ("owner.billing.manage", "Manage Owner Billing"),
]

# ─── Role → Permission mappings ──────────────────────────────────────
ROLE_DEFINITIONS = {
    "system_owner": {
        "display_name": "System Owner",
        "description": "Global system administrator with full platform access.",
        "is_system_role": True,
        "permissions": [p[0] for p in PERMISSIONS],  # All permissions
    },
    "org_admin": {
        "display_name": "Organization Admin",
        "description": "Organization administrator with full org management access.",
        "is_system_role": False,
        "permissions": [
            "dashboard.view", "matches.view", "matches.create", "matches.update",
            "teams.view", "teams.manage",
            "analysis.run", "analysis.view",
            "incidents.view", "incidents.review", "incidents.override",
            "reports.view", "reports.export",
            "members.view", "members.invite", "members.update_role",
            "subscription.view", "subscription.manage",
            "settings.manage",
        ],
    },
    "referee": {
        "display_name": "Referee",
        "description": "Match referee with review access.",
        "is_system_role": False,
        "permissions": [
            "dashboard.view", "matches.view",
            "analysis.view",
            "incidents.view", "incidents.review",
            "reports.view",
        ],
    },
    "coach": {
        "display_name": "Coach",
        "description": "Team coach with viewing and basic analysis access.",
        "is_system_role": False,
        "permissions": [
            "dashboard.view", "matches.view",
            "teams.view",
            "analysis.view",
            "incidents.view",
            "reports.view",
        ],
    },
    "analyst": {
        "display_name": "Analyst",
        "description": "Match analyst with full analysis and reporting capabilities.",
        "is_system_role": False,
        "permissions": [
            "dashboard.view", "matches.view", "matches.create", "matches.update",
            "teams.view", "teams.manage",
            "analysis.run", "analysis.view",
            "incidents.view", "incidents.review",
            "reports.view", "reports.export",
        ],
    },
}

# ─── Plan feature definitions ────────────────────────────────────────
PLAN_FEATURES = [
    ("basic_dashboard", "Basic Dashboard"),
    ("basic_match_upload", "Basic Match Upload"),
    ("basic_analysis", "Basic Analysis"),
    ("limited_review_history", "Limited Review History"),
    ("full_dashboard", "Full Dashboard"),
    ("full_match_upload", "Full Match Upload"),
    ("full_analysis", "Full Analysis"),
    ("review_workflow", "Review Workflow"),
    ("member_management", "Member Management"),
    ("advanced_analytics", "Advanced Analytics"),
    ("foul_review", "AI Foul Review"),
]

FREE_FEATURES = [
    "basic_dashboard",
    "basic_match_upload",
    "basic_analysis",
    "limited_review_history",
]

PREMIUM_FEATURES = [
    "basic_dashboard",
    "basic_match_upload",
    "basic_analysis",
    "limited_review_history",
    "full_dashboard",
    "full_match_upload",
    "full_analysis",
    "review_workflow",
    "member_management",
    "advanced_analytics",
    "foul_review",
]


class Command(BaseCommand):
    help = "Seed roles, permissions, plans, and plan features for the RBAC system."

    def handle(self, *args, **options):
        self._seed_permissions()
        self._seed_roles()
        self._seed_plan_features()
        self._seed_plans()
        self.stdout.write(self.style.SUCCESS("✓ RBAC seed data created successfully."))

    def _seed_permissions(self):
        for codename, name in PERMISSIONS:
            Permission.objects.get_or_create(
                codename=codename,
                defaults={"name": name},
            )
        self.stdout.write(f"  Permissions: {len(PERMISSIONS)} ensured.")

    def _seed_roles(self):
        for role_name, defn in ROLE_DEFINITIONS.items():
            role, _ = Role.objects.get_or_create(
                name=role_name,
                defaults={
                    "display_name": defn["display_name"],
                    "description": defn["description"],
                    "is_system_role": defn["is_system_role"],
                },
            )
            # Sync permissions
            for perm_codename in defn["permissions"]:
                perm = Permission.objects.filter(codename=perm_codename).first()
                if perm:
                    RolePermission.objects.get_or_create(role=role, permission=perm)
            self.stdout.write(f"  Role '{role_name}': {len(defn['permissions'])} permissions.")

    def _seed_plan_features(self):
        for codename, name in PLAN_FEATURES:
            PlanFeature.objects.get_or_create(
                codename=codename,
                defaults={"name": name},
            )
        self.stdout.write(f"  Plan features: {len(PLAN_FEATURES)} ensured.")

    def _seed_plans(self):
        free_plan, _ = Plan.objects.get_or_create(
            name="free",
            defaults={
                "display_name": "Free",
                "description": "Basic access to Foulpraisal.",
                "price": 0,
                "is_default": True,
                "upload_limit": 5,
                "duration_days": None,
            },
        )
        # Ensure limits are set even if plan already existed
        Plan.objects.filter(pk=free_plan.pk).update(
            upload_limit=5, duration_days=None,
        )
        for codename in FREE_FEATURES:
            feat = PlanFeature.objects.filter(codename=codename).first()
            if feat:
                PlanFeatureMapping.objects.get_or_create(plan=free_plan, feature=feat)
        self.stdout.write(f"  Free plan: {len(FREE_FEATURES)} features. Limits: 5 uploads/month.")

        premium_plan, _ = Plan.objects.get_or_create(
            name="premium",
            defaults={
                "display_name": "Premium",
                "description": "Full access to all Foulpraisal features.",
                "price": 999,
                "is_default": False,
                "upload_limit": None,
                "duration_days": 365,
            },
        )
        # Ensure limits are set even if plan already existed
        Plan.objects.filter(pk=premium_plan.pk).update(
            upload_limit=None, duration_days=365,
        )
        for codename in PREMIUM_FEATURES:
            feat = PlanFeature.objects.filter(codename=codename).first()
            if feat:
                PlanFeatureMapping.objects.get_or_create(plan=premium_plan, feature=feat)
        self.stdout.write(f"  Premium plan: {len(PREMIUM_FEATURES)} features. Unlimited uploads.")
