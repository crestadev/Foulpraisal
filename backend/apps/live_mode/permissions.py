"""
Live Mode permissions.
"""
from rest_framework import permissions


class CanAccessLiveMode(permissions.BasePermission):
    """
    Allow only org admins whose organization is active and verified.
    Keeps permission modular so other roles can be added later.
    """
    message = "Live Mode is restricted to Organization Admins with a verified, active organization."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        # System owners bypass
        if getattr(user, "is_system_owner", False):
            return True
        # Must have an active organization
        org = getattr(user, "organization", None)
        if not org or not org.is_active:
            return False
        if org.access_status != "active":
            return False
        # Must be org_admin role
        try:
            return user.user_role.role.name == "org_admin"
        except Exception:
            return False
