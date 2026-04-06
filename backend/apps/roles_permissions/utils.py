"""
Utility helpers for checking permissions and plan features.
Used by decorators and DRF permission classes.
"""


def get_user_permissions(user):
    """Return set of permission codenames for a user."""
    if not user or not user.is_authenticated:
        return set()
    if getattr(user, "is_system_owner", False):
        # System owner has all permissions
        from .models import Permission
        return set(Permission.objects.values_list("codename", flat=True))
    try:
        user_role = user.user_role
    except Exception:
        # Fallback: try to match the accounts.User.role field directly.
        role_value = getattr(user, "role", "")
        if not role_value:
            return set()
        from .models import Role
        role = Role.objects.filter(name=role_value).first()
        if role is None:
            return set()
        return set(role.role_permissions.values_list("permission__codename", flat=True))
    return set(
        user_role.role.role_permissions.values_list("permission__codename", flat=True)
    )


def get_user_plan_features(user):
    """Return set of plan feature codenames for the user's org subscription."""
    if not user or not user.is_authenticated:
        return set()
    if getattr(user, "is_system_owner", False):
        # System owner sees everything
        from apps.subscriptions.models import PlanFeature
        return set(PlanFeature.objects.values_list("codename", flat=True))
    org = getattr(user, "organization", None)
    if not org:
        return set()
    try:
        sub = org.subscription
        if sub:
            # Lazy expiry check
            sub.check_expiry()
            if sub.is_active:
                return set(
                    sub.plan.features.values_list("feature__codename", flat=True)
                )
    except Exception:
        pass
    return set()


def user_has_permission(user, perm_codename):
    """Check if user has a specific permission.
    Supports both exact ('members.view:any') and unscoped ('members.view')
    checks — an unscoped check matches any scoped variant."""
    perms = get_user_permissions(user)
    if perm_codename in perms:
        return True
    # If no scope suffix, match any scoped variant
    if ":" not in perm_codename:
        prefix = perm_codename + ":"
        return any(p.startswith(prefix) for p in perms)
    return False


def user_has_plan_feature(user, feature_codename):
    """Check if the user's org plan includes a feature."""
    return feature_codename in get_user_plan_features(user)


def get_user_organization(user):
    """
    Resolve the active organization for a user.
    Returns None for unauthenticated users or system owners without an org.
    """
    if not user or not user.is_authenticated:
        return None
    return getattr(user, "organization", None)
