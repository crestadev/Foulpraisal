"""
Live Mode permissions — modular so more roles can be added later.
"""
from rest_framework import permissions


class CanAccessLiveMode(permissions.BasePermission):
    """
    Only allow Organization Admins of active/verified organizations.
    """
    message = "Live Mode is restricted to Organization Admins of verified organizations."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        # Must belong to an org
        org = getattr(user, "organization", None)
        if not org:
            return False

        # Org must be active (verified)
        if org.access_status != "active":
            return False

        # Must be org_admin
        try:
            return user.user_role.role.name == "org_admin"
        except Exception:
            return False
