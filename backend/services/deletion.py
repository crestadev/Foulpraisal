"""
Centralized deletion services for organizations and users.
All destructive operations go through here for consistency, audit logging,
and proper cascade handling.
"""
import logging

from django.db import transaction

from services.storage import delete_file_field

logger = logging.getLogger(__name__)


def delete_organization(organization, *, actor=None):
    """
    Permanently delete an organization and all dependent data.

    Cascade handled by Django ORM for FK(on_delete=CASCADE):
      - Team, Match (→ AnalysisJob, FoulReviewJob, PlayerLabel, etc.)
      - Invitation (→ InvitationOTP)
      - OrganizationSubscription, SubscriptionHistory

    Manually handled:
      - Media files: org logo, match videos, analysis videos, foul clips
      - Users belonging to this org are hard-deleted
      - ContactRequest.sender_organization is SET_NULL by DB

    Returns a summary dict of what was deleted.
    """
    from django.contrib.auth import get_user_model
    from apps.roles_permissions.models import UserRole
    from apps.matches.models import Match
    from apps.matches.services import delete_match
    from apps.subscriptions.models import Invoice

    User = get_user_model()

    org_name = organization.name
    org_pk = organization.pk

    with transaction.atomic():
        # Collect org members (excluding the actor if they are system owner)
        org_members = User.objects.filter(organization=organization)
        member_count = org_members.count()
        member_usernames = list(org_members.values_list("username", flat=True))

        # Clean up all media files belonging to org matches BEFORE deleting users/org
        for match in Match.objects.filter(organization=organization):
            delete_match(match)

        # Clean up invoice PDF files
        for invoice in Invoice.objects.filter(organization=organization):
            delete_file_field(invoice, "pdf_file")

        # Delete UserRole entries for all org members
        UserRole.objects.filter(user__organization=organization).delete()

        # Hard-delete all org member user accounts
        org_members.delete()

        # Clean up the organization logo
        delete_file_field(organization, "logo")

        # Delete the organization (cascades remaining DB rows)
        organization.delete()

    summary = {
        "organization_name": org_name,
        "organization_id": org_pk,
        "members_deleted": member_count,
        "member_usernames": member_usernames,
    }

    logger.info("Deleted organization '%s' (pk=%s) with %d members", org_name, org_pk, member_count)
    return summary


def delete_user(user, *, actor=None):
    """
    Permanently delete a user account.

    If the user is the primary owner of their organization, the entire
    organization is deleted (cascading to all org data and members).

    If the user is the only org admin, deletion is blocked — another admin
    must be assigned first.

    If the user is a non-primary member, only that user is deleted.

    Returns a summary dict of what was deleted.
    """
    from apps.roles_permissions.models import UserRole
    from apps.matches.models import Match
    from apps.matches.services import delete_match

    username = user.username
    user_pk = user.pk
    org = user.organization
    is_primary_owner = org and org.owner_user_id == user.pk

    # Block deletion of the only org admin (unless they're the primary owner
    # in which case the entire org is deleted)
    if org and not is_primary_owner:
        try:
            user_role = user.user_role.role.name
        except Exception:
            user_role = None
        if user_role == "org_admin":
            other_admins = UserRole.objects.filter(
                role__name="org_admin",
                user__organization=org,
                user__is_active_member=True,
            ).exclude(user=user).exists()
            if not other_admins:
                raise ValueError(
                    "Cannot delete the only Organization Admin. "
                    "Assign another org admin first."
                )

    with transaction.atomic():
        if is_primary_owner:
            # Deleting primary owner → delete entire organization
            org_summary = delete_organization(org, actor=actor)
            return {
                "user_deleted": username,
                "user_id": user_pk,
                "was_primary_owner": True,
                "organization_deleted": org_summary,
            }
        else:
            # Clean up match media files before deleting user
            for match in Match.objects.filter(uploaded_by=user):
                delete_match(match)

            # Non-primary member/admin → delete only this user
            UserRole.objects.filter(user=user).delete()
            user.delete()
            return {
                "user_deleted": username,
                "user_id": user_pk,
                "was_primary_owner": False,
                "organization_deleted": None,
            }


def transfer_ownership(organization, new_owner):
    """
    Transfer primary ownership of an organization to a different user.
    The new owner must belong to the same organization.
    """
    if new_owner.organization_id != organization.pk:
        raise ValueError("New owner must be a member of the organization.")
    organization.owner_user = new_owner
    organization.save(update_fields=["owner_user"])
    return True


def resolve_primary_owner(organization):
    """
    Determine the primary owner of an organization.
    Returns the owner_user if set, otherwise None.
    """
    return organization.owner_user
