from rest_framework import permissions


class IsAdmin(permissions.BasePermission):
    """Allow only users with admin role."""

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "admin"


class IsReferee(permissions.BasePermission):
    """Allow only users with referee role."""

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "referee"


class IsAnalyst(permissions.BasePermission):
    """Allow only users with analyst role."""

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == "analyst"


class IsAdminOrAnalyst(permissions.BasePermission):
    """Allow admin or analyst roles — used for write operations."""

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role in ("admin", "analyst")


class RoleBasedMatchAccess(permissions.BasePermission):
    """
    Role-aware permission for match/analysis endpoints:
    - Admin and Analyst: full access
    - Referee: read-only access (safe HTTP methods only)
    """

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if request.user.role in ("admin", "analyst"):
            return True
        if request.user.role == "referee" and request.method in permissions.SAFE_METHODS:
            return True
        return False
