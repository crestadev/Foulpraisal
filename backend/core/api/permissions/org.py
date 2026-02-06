# core/api/permissions/org.py
"""
Organisation-level permissions.
"""
from rest_framework.permissions import BasePermission


class IsOrgMember(BasePermission):
    """
    Allows access only to authenticated users who are members of an organisation.
    """
    message = "You must be a member of an organisation to access this resource."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        return hasattr(request.user, "org_membership") and request.user.org_membership is not None


class IsOrgAdmin(BasePermission):
    """
    Allows access only to organisation admins.
    """
    message = "You must be an organisation admin to perform this action."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        return membership.role == "ORG_ADMIN"


class IsOrgManager(BasePermission):
    """
    Allows access to organisation admins and managers.
    """
    message = "You must be an organisation admin or manager to perform this action."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        return membership.role in ("ORG_ADMIN", "MANAGER")


class IsOrgAdminOrManager(BasePermission):
    """
    Allows access to admins and managers for write operations,
    read-only for other members.
    """
    message = "You must be an organisation admin or manager to modify this resource."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        
        # Read operations allowed for all members
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True
        
        # Write operations only for admin/manager
        return membership.role in ("ORG_ADMIN", "MANAGER")


class IsRefereeOrAbove(BasePermission):
    """
    Allows access to referees, analysts, managers, and admins.
    Primarily for live match operations.
    """
    message = "You must be a referee or higher to perform this action."
    
    ALLOWED_ROLES = ("ORG_ADMIN", "MANAGER", "ANALYST", "REFEREE")

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        return membership.role in self.ALLOWED_ROLES


class IsAnalystOrAbove(BasePermission):
    """
    Allows access to analysts, managers, and admins.
    For analysis and review operations.
    """
    message = "You must be an analyst or higher to perform this action."
    
    ALLOWED_ROLES = ("ORG_ADMIN", "MANAGER", "ANALYST")

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        return membership.role in self.ALLOWED_ROLES


def has_org_permission(user, required_roles):
    """
    Check if user has one of the required roles.
    
    Args:
        user: User instance
        required_roles: List or tuple of role strings
        
    Returns:
        bool: True if user has permission
    """
    if not user or not user.is_authenticated:
        return False
    membership = getattr(user, "org_membership", None)
    if not membership:
        return False
    return membership.role in required_roles


def get_user_org(user):
    """
    Get the organisation for a user.
    
    Args:
        user: User instance
        
    Returns:
        Organisation or None
    """
    if not user or not user.is_authenticated:
        return None
    membership = getattr(user, "org_membership", None)
    if not membership:
        return None
    return membership.organisation
