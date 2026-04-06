"""
Live Mode permissions — uses centralized permission service.
"""
from rest_framework import permissions
from apps.roles_permissions.permission_service import (
    can_view_live, can_operate_live, is_system_owner,
)


class CanAccessLiveMode(permissions.BasePermission):
    """
    Allow any org member who can view live sessions (Org Admin + Referee).
    Used for read endpoints (list, detail, incidents, events, source-status).
    """
    message = "Live Mode requires an appropriate role with a verified, active organization."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if is_system_owner(user):
            return True
        org = getattr(user, "organization", None)
        if not org or not org.is_active:
            return False
        if org.access_status != "active":
            return False
        return can_view_live(user)


class CanOperateLiveSession(permissions.BasePermission):
    """
    Allow members who can operate (start/stop/trigger/upload) live sessions.
    Used for write endpoints that actively change a running session.
    """
    message = "Only Org Admins, Competition Managers, and Referees can operate live sessions."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if is_system_owner(user):
            return True
        org = getattr(user, "organization", None)
        if not org or not org.is_active:
            return False
        if org.access_status != "active":
            return False
        return can_operate_live(user)
