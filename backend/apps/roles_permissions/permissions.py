"""
DRF permission classes for the new RBAC system.
These replace the old hardcoded role checks in apps.accounts.permissions.
"""
from rest_framework import permissions
from .utils import user_has_permission, user_has_plan_feature


class OrgNotSuspended(permissions.BasePermission):
    """
    Denies access if the authenticated user's organization is suspended.
    System owners bypass this check.
    """
    message = "This organization has been suspended. Contact Foulpraisal Support for assistance."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return True  # anonymous access handled elsewhere
        if getattr(user, "is_system_owner", False):
            return True
        org = getattr(user, "organization", None)
        if org and not org.is_active:
            return False
        return True


class OrgAccessActive(permissions.BasePermission):
    """
    Denies access when the user's organization has access_status != 'active'.
    Apply this to endpoints that require a fully verified organization:
      match upload, analysis, invitations, subscription upgrade, etc.
    System owners bypass this check.
    """
    message = "Your organization must be verified before full access is enabled."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return True
        if getattr(user, "is_system_owner", False):
            return True
        org = getattr(user, "organization", None)
        if not org:
            return True
        return org.access_status == "active"


class HasPermission(permissions.BasePermission):
    """
    DRF permission class that checks for a specific app-level permission.
    Usage on a view:
        permission_classes = [HasPermission]
        required_permission = "matches.create"
    """
    def has_permission(self, request, view):
        perm = getattr(view, "required_permission", None)
        if perm is None:
            return True
        return user_has_permission(request.user, perm)


class HasPlanFeature(permissions.BasePermission):
    """
    DRF permission class that checks the user's org plan feature.
    Usage:
        permission_classes = [HasPlanFeature]
        required_plan_feature = "full_analysis"
    """
    def has_permission(self, request, view):
        feat = getattr(view, "required_plan_feature", None)
        if feat is None:
            return True
        return user_has_plan_feature(request.user, feat)


class IsSystemOwner(permissions.BasePermission):
    """Only allow system owners."""
    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and getattr(request.user, "is_system_owner", False)
        )


class IsOrgAdmin(permissions.BasePermission):
    """Only allow organization admins."""
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        try:
            return request.user.user_role.role.name == "org_admin"
        except Exception:
            return False


class IsOrgMember(permissions.BasePermission):
    """Ensure user belongs to an organization."""
    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and getattr(request.user, "organization_id", None) is not None
        )
