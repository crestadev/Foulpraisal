"""
Migrate existing users who have no organization to a default org.
Run: python manage.py migrate_existing_users
"""
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.subscriptions.models import Plan, OrganizationSubscription

User = get_user_model()

# V2 role names — the User.role field now uses the same names as roles_permissions.Role
VALID_ROLES = {"org_admin", "analyst", "referee", "team_manager", "competition_manager"}


class Command(BaseCommand):
    help = "Migrate existing users without organizations to a default organization."

    def handle(self, *args, **options):
        users_without_org = User.objects.filter(organization__isnull=True, is_system_owner=False)

        if not users_without_org.exists():
            self.stdout.write("No users need migration.")
            return

        # Create or get a default org
        org, created = Organization.objects.get_or_create(
            slug="default-org",
            defaults={"name": "Default Organization"},
        )
        if created:
            default_plan = Plan.objects.filter(is_default=True).first()
            if default_plan:
                OrganizationSubscription.objects.get_or_create(
                    organization=org,
                    defaults={"plan": default_plan},
                )
            self.stdout.write(f"  Created default organization: {org.name}")

        migrated = 0
        for user in users_without_org:
            user.organization = org
            user.save(update_fields=["organization"])

            # Use the user's role field directly (V2 names match)
            role_name = user.role if user.role in VALID_ROLES else "analyst"
            role = Role.objects.filter(name=role_name).first()
            if role and not UserRole.objects.filter(user=user).exists():
                UserRole.objects.create(user=user, role=role)

            migrated += 1
            self.stdout.write(f"  Migrated {user.username} → {org.name} as {role_name}")

        self.stdout.write(self.style.SUCCESS(f"✓ Migrated {migrated} users."))
