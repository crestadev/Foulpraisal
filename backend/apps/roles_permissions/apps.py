from django.apps import AppConfig


class RolesPermissionsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.roles_permissions"
    verbose_name = "Roles & Permissions"

    def ready(self):
        from django.db.models.signals import post_migrate
        post_migrate.connect(_auto_seed_rbac, sender=self)


def _auto_seed_rbac(sender, **kwargs):
    """Auto-seed roles, permissions, plans, and plan features after migration."""
    try:
        from django.core.management import call_command
        call_command("seed_rbac", verbosity=0)
    except Exception:
        pass
