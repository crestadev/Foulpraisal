"""
V2 Seed roles, permissions, plans, and plan features.
Run: python manage.py seed_rbac
"""
from django.core.management.base import BaseCommand
from apps.roles_permissions.models import Permission, Role, RolePermission
from apps.roles_permissions.role_constants import (
    ALL_PERMISSIONS, ROLE_PERMISSIONS, ROLE_DISPLAY, ALL_ROLES,
)
from apps.subscriptions.models import Plan, PlanFeature, PlanFeatureMapping


# ─── Plan feature definitions ────────────────────────────────────────
PLAN_FEATURES = [
    ("basic_dashboard", "Basic Dashboard"),
    ("basic_match_upload", "Basic Match Upload"),
    ("basic_analysis", "Basic Analysis"),
    ("limited_review_history", "Limited Review History"),
    ("teams_access", "Teams Access"),
    ("support_access", "Support Access"),
    ("full_dashboard", "Full Dashboard"),
    ("full_match_upload", "Full Match Upload"),
    ("full_analysis", "Full Analysis"),
    ("rerun_analysis", "Re-run Analysis"),
    ("create_fixture", "Create Fixture"),
    ("public_visibility", "Public Visibility"),
    ("assignments_full", "Full Assignments"),
    ("live_control_full", "Full Live Control"),
    ("watch_live", "Watch Live"),
    ("publishing_full", "Full Publishing"),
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
    "teams_access",
    "support_access",
]

PREMIUM_FEATURES = [
    "basic_dashboard",
    "basic_match_upload",
    "basic_analysis",
    "limited_review_history",
    "teams_access",
    "support_access",
    "full_dashboard",
    "full_match_upload",
    "full_analysis",
    "rerun_analysis",
    "create_fixture",
    "public_visibility",
    "assignments_full",
    "live_control_full",
    "watch_live",
    "publishing_full",
    "review_workflow",
    "member_management",
    "advanced_analytics",
    "foul_review",
]


class Command(BaseCommand):
    help = "Seed V2 roles, scoped permissions, plans, and plan features."

    def handle(self, *args, **options):
        self._seed_permissions()
        self._seed_roles()
        self._seed_plan_features()
        self._seed_plans()
        self.stdout.write(self.style.SUCCESS("V2 RBAC seed data created successfully."))

    def _seed_permissions(self):
        """Create or update all scoped permissions."""
        # Remove old unscoped permissions that have been replaced
        old_codenames = {
            "matches.view", "matches.create", "matches.update", "matches.publish",
            "matches.archive", "matches.delete",
            "teams.view", "teams.manage", "teams.manage_assigned", "teams.delete",
            "analysis.run", "analysis.view",
            "incidents.view", "incidents.review", "incidents.override",
            "live.view", "live.operate", "live.manage", "live.events", "live.review",
            "reports.view", "reports.export",
            "members.view", "members.invite", "members.update_role",
            "subscription.view", "subscription.manage",
            "settings.manage",
        }
        new_codenames = {p[0] for p in ALL_PERMISSIONS}
        stale = old_codenames - new_codenames
        if stale:
            deleted_count, _ = Permission.objects.filter(codename__in=stale).delete()
            if deleted_count:
                self.stdout.write(f"  Removed {deleted_count} old unscoped permissions.")

        for codename, name in ALL_PERMISSIONS:
            perm, created = Permission.objects.get_or_create(
                codename=codename,
                defaults={"name": name},
            )
            if not created:
                perm.name = name
                perm.save(update_fields=["name"])
        self.stdout.write(f"  Permissions: {len(ALL_PERMISSIONS)} ensured.")

    def _seed_roles(self):
        """Create or update all V2 roles and remove stale ones."""
        # Remove roles that are NOT in the V2 set
        stale_roles = Role.objects.exclude(name__in=ALL_ROLES)
        if stale_roles.exists():
            names = list(stale_roles.values_list("name", flat=True))
            # Reassign any users on stale roles to analyst before deleting
            from apps.roles_permissions.models import UserRole
            analyst_role = Role.objects.filter(name="analyst").first()
            for sr in stale_roles:
                migrated = 0
                if analyst_role:
                    migrated = UserRole.objects.filter(role=sr).update(role=analyst_role)
                sr.role_permissions.all().delete()
                sr.delete()
            self.stdout.write(f"  Removed stale roles: {names}")

        for role_name in ALL_ROLES:
            meta = ROLE_DISPLAY[role_name]
            role, created = Role.objects.get_or_create(
                name=role_name,
                defaults={
                    "display_name": meta["display_name"],
                    "description": meta["description"],
                    "is_system_role": meta["is_system_role"],
                },
            )
            if not created:
                role.display_name = meta["display_name"]
                role.description = meta["description"]
                role.is_system_role = meta["is_system_role"]
                role.save()

            desired_perms = set(ROLE_PERMISSIONS[role_name])
            current_perms = set(role.role_permissions.values_list("permission__codename", flat=True))

            # Remove stale
            stale = current_perms - desired_perms
            if stale:
                RolePermission.objects.filter(role=role, permission__codename__in=stale).delete()

            # Add new
            for perm_codename in desired_perms - current_perms:
                perm = Permission.objects.filter(codename=perm_codename).first()
                if perm:
                    RolePermission.objects.get_or_create(role=role, permission=perm)

            self.stdout.write(f"  Role '{role_name}': {len(desired_perms)} permissions.")

    def _seed_plan_features(self):
        for codename, name in PLAN_FEATURES:
            PlanFeature.objects.get_or_create(
                codename=codename, defaults={"name": name},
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
                "analysis_limit": 5,
                "duration_days": None,
            },
        )
        Plan.objects.filter(pk=free_plan.pk).update(upload_limit=5, analysis_limit=5, duration_days=None)
        for codename in FREE_FEATURES:
            feat = PlanFeature.objects.filter(codename=codename).first()
            if feat:
                PlanFeatureMapping.objects.get_or_create(plan=free_plan, feature=feat)
        self.stdout.write(f"  Free plan: {len(FREE_FEATURES)} features.")

        premium_plan, _ = Plan.objects.get_or_create(
            name="premium",
            defaults={
                "display_name": "Premium",
                "description": "Full access to all Foulpraisal features.",
                "price": 999,
                "is_default": False,
                "upload_limit": None,
                "analysis_limit": None,
                "duration_days": 365,
            },
        )
        Plan.objects.filter(pk=premium_plan.pk).update(upload_limit=None, analysis_limit=None, duration_days=365)
        for codename in PREMIUM_FEATURES:
            feat = PlanFeature.objects.filter(codename=codename).first()
            if feat:
                PlanFeatureMapping.objects.get_or_create(plan=premium_plan, feature=feat)
        self.stdout.write(f"  Premium plan: {len(PREMIUM_FEATURES)} features.")
