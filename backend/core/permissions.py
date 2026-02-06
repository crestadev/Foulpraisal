from rest_framework.permissions import BasePermission
from .models import OrganisationMember


class BaseRolePermission(BasePermission):
    allowed_roles = []

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        membership = OrganisationMember.objects.filter(
            user=request.user
        ).first()

        if not membership:
            return False

        return membership.role in self.allowed_roles


class IsOrgAdmin(BaseRolePermission):
    allowed_roles = ["ORG_ADMIN"]


class IsManager(BaseRolePermission):
    allowed_roles = ["MANAGER"]


class IsCoach(BaseRolePermission):
    allowed_roles = ["COACH"]


class IsReferee(BaseRolePermission):
    allowed_roles = ["REFEREE"]


class IsAnalyst(BaseRolePermission):
    allowed_roles = ["ANALYST"]

class IsPremiumOrganisation(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        membership = OrganisationMember.objects.filter(
            user=request.user
        ).select_related("organisation").first()

        if not membership:
            return False

        return membership.organisation.subscription_plan == "PREMIUM"
