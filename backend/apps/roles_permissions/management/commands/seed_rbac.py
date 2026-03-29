"""
Seed roles, permissions, plans, and plan features.
Run: python manage.py seed_rbac
"""
from django.core.management.base import BaseCommand
from apps.roles_permissions.models import Permission, Role, RolePermission
from apps.roles_permissions.role_constants import (
    ALL_PERMISSIONS, ROLE_PERMISSIONS, ROLE_DISPLAY, V1_ROLES, LEGACY_ROLE_MAP,
)
from apps.subscriptions.models import Plan, PlanFeature, PlanFeatureMapping


# ─── Permission definitions (from role_constants) ────────────────────
PERMISSIONS = ALL_PERMISSIONS

# ─── Role definitions (built from role_constants) ────────────────────
ROLE_DEFINITIONS = {}
for role_name in V1_ROLES:
    meta = ROLE_DISPLAY[role_name]
    ROLE_DEFINITIONS[role_name] = {
        "display_name": meta["display_name"],
        "description": meta["description"],
        "is_system_role": meta["is_system_role"],
        "permissions": ROLE_PERMISSIONS[role_name],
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
        self._migrate_legacy_roles()
        self._seed_roles()
        self._seed_plan_features()
        self._seed_plans()
        self.stdout.write(self.style.SUCCESS("✓ RBAC seed data created successfully."))

    def _seed_permissions(self):
        for codename, name in PERMISSIONS:
            perm, created = Permission.objects.get_or_create(
                codename=codename,
                defaults={"name": name},
            )
            if not created:
                perm.name = name
                perm.save(update_fields=["name"])
        self.stdout.write(f"  Permissions: {len(PERMISSIONS)} ensured.")

    def _migrate_legacy_roles(self):
        """Restore match_official back to referee and reassign coach→analyst."""
        # Rename match_official back to referee if it exists
        mo_role = Role.objects.filter(name="match_official").first()
        referee_role = Role.objects.filter(name="referee").first()

        if mo_role and not referee_role:
            mo_role.name = "referee"
            mo_role.display_name = "Referee"
            mo_role.description = "Operational live match user — runs live sessions, flags incidents, adds events."
            mo_role.save()
            self.stdout.write("  Renamed role 'match_official' → 'referee'.")

        # Reassign coach users to analyst
        coach_role = Role.objects.filter(name="coach").first()
        analyst_role = Role.objects.filter(name="analyst").first()
        if coach_role and analyst_role:
            from apps.roles_permissions.models import UserRole
            migrated = UserRole.objects.filter(role=coach_role).update(role=analyst_role)
            if migrated:
                self.stdout.write(f"  Migrated {migrated} coach user(s) → analyst.")
            # Clean up old coach role permissions and delete role
            coach_role.role_permissions.all().delete()
            coach_role.delete()
            self.stdout.write("  Removed legacy 'coach' role.")

    def _seed_roles(self):
        for role_name, defn in ROLE_DEFINITIONS.items():
            role, created = Role.objects.get_or_create(
                name=role_name,
                defaults={
                    "display_name": defn["display_name"],
                    "description": defn["description"],
                    "is_system_role": defn["is_system_role"],
                },
            )
            if not created:
                # Update metadata in case it changed
                role.display_name = defn["display_name"]
                role.description = defn["description"]
                role.is_system_role = defn["is_system_role"]
                role.save()

            # Sync permissions: remove stale, add new
            current_perms = set(role.role_permissions.values_list("permission__codename", flat=True))
            desired_perms = set(defn["permissions"])

            # Remove permissions no longer in the role
            stale = current_perms - desired_perms
            if stale:
                RolePermission.objects.filter(role=role, permission__codename__in=stale).delete()

            # Add missing permissions
            for perm_codename in desired_perms - current_perms:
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
