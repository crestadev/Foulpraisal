from django.contrib.auth import get_user_model
from django.db.models import Count, Q
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.permissions import IsSystemOwner
from apps.organizations.models import Organization
from apps.organizations.serializers import OrganizationSerializer
from apps.subscriptions.models import OrganizationSubscription, Plan, SubscriptionHistory
from apps.subscriptions.serializers import OrganizationSubscriptionSerializer
from apps.communications.models import EmailLog
from apps.communications.serializers import EmailLogSerializer
from .models import AuditLog

User = get_user_model()


class OwnerDashboardView(APIView):
    """GET /api/owner/dashboard/ — owner summary stats."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.matches.models import Match
        from apps.contact.models import ContactRequest

        total_orgs = Organization.objects.count()
        suspended_orgs = Organization.objects.filter(is_active=False).count()
        orgs_without_sub = Organization.objects.filter(subscription__isnull=True).count()

        # Support thread counts
        total_support = ContactRequest.objects.count()
        open_support = ContactRequest.objects.exclude(status="resolved").count()

        data = {
            "total_organizations": total_orgs,
            "active_organizations": Organization.objects.filter(is_active=True).count(),
            "suspended_organizations": suspended_orgs,
            "total_users": User.objects.filter(is_system_owner=False).count(),
            "total_matches": Match.objects.count(),
            "active_subscriptions": OrganizationSubscription.objects.filter(
                status=OrganizationSubscription.Status.ACTIVE
            ).count(),
            "premium_organizations": OrganizationSubscription.objects.filter(
                plan__name="premium",
                status=OrganizationSubscription.Status.ACTIVE,
            ).count(),
            "orgs_without_subscription": orgs_without_sub,
            "total_support_threads": total_support,
            "open_support_threads": open_support,
            "plans_summary": [],
            "recent_organizations": [],
            "recent_activity": [],
        }

        # Plan distribution
        plans = Plan.objects.annotate(
            org_count=Count("subscriptions")
        ).values("name", "display_name", "org_count")
        data["plans_summary"] = list(plans)

        # Recent organizations with member count and plan
        recent_orgs = Organization.objects.order_by("-created_at")[:10]
        for org in recent_orgs:
            plan_name = None
            try:
                plan_name = org.subscription.plan.display_name
            except Exception:
                pass
            data["recent_organizations"].append({
                "id": org.id,
                "name": org.name,
                "member_count": org.members.count(),
                "plan_name": plan_name or "Free",
                "created_at": org.created_at,
            })

        # Recent audit activity
        recent_logs = AuditLog.objects.select_related("actor").order_by("-created_at")[:5]
        for log in recent_logs:
            data["recent_activity"].append({
                "id": log.id,
                "actor": log.actor.username if log.actor else "System",
                "action": log.action,
                "created_at": log.created_at,
            })

        return Response(data)


class OwnerOrganizationListView(APIView):
    """GET /api/owner/organizations/ — list all organizations."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        orgs = Organization.objects.all()
        return Response(OrganizationSerializer(orgs, many=True).data)


class OwnerOrganizationDetailView(APIView):
    """GET /api/owner/organizations/<pk>/ — org detail with members."""
    permission_classes = [IsSystemOwner]

    def get(self, request, pk):
        try:
            org = Organization.objects.get(pk=pk)
        except Organization.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        members = User.objects.filter(organization=org).values(
            "id", "username", "email", "is_active_member", "date_joined"
        )
        sub = None
        try:
            sub = OrganizationSubscriptionSerializer(org.subscription).data
        except OrganizationSubscription.DoesNotExist:
            pass

        return Response({
            "organization": OrganizationSerializer(org).data,
            "owner_username": org.owner_user.username if org.owner_user else None,
            "owner_id": org.owner_user.pk if org.owner_user else None,
            "members": list(members),
            "subscription": sub,
        })


class OwnerOrganizationActionView(APIView):
    """POST /api/owner/organizations/<pk>/<action>/ — suspend, reactivate, or delete."""
    permission_classes = [IsSystemOwner]

    ALLOWED_ACTIONS = {"suspend", "reactivate", "delete"}

    def post(self, request, pk, action):
        if action not in self.ALLOWED_ACTIONS:
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            org = Organization.objects.get(pk=pk)
        except Organization.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if action == "suspend":
            org.is_active = False
            org.save(update_fields=["is_active"])
            AuditLog.objects.create(
                actor=request.user,
                action=f"Suspended organization '{org.name}'",
                target_type="organization",
                target_id=org.pk,
            )
            return Response({"detail": f"Organization '{org.name}' suspended."})

        if action == "reactivate":
            org.is_active = True
            org.save(update_fields=["is_active"])
            AuditLog.objects.create(
                actor=request.user,
                action=f"Reactivated organization '{org.name}'",
                target_type="organization",
                target_id=org.pk,
            )
            return Response({"detail": f"Organization '{org.name}' reactivated."})

        if action == "delete":
            from services.deletion import delete_organization
            org_name = org.name
            org_pk = org.pk
            summary = delete_organization(org, actor=request.user)
            AuditLog.objects.create(
                actor=request.user,
                action=f"Permanently deleted organization '{org_name}'",
                target_type="organization",
                target_id=org_pk,
                details=summary,
            )
            return Response({"detail": f"Organization '{org_name}' and all associated data permanently deleted."})


class OwnerUserActionView(APIView):
    """POST /api/owner/users/<pk>/<action>/ — deactivate, reactivate, remove, delete."""
    permission_classes = [IsSystemOwner]

    ALLOWED_ACTIONS = {"deactivate", "reactivate", "remove", "delete"}

    def post(self, request, pk, action):
        if action not in self.ALLOWED_ACTIONS:
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=pk, is_system_owner=False)
        except User.DoesNotExist:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        if action == "deactivate":
            user.is_active_member = False
            user.save(update_fields=["is_active_member"])
            AuditLog.objects.create(
                actor=request.user,
                action=f"Deactivated user '{user.username}'",
                target_type="user",
                target_id=user.pk,
            )
            return Response({"detail": f"User '{user.username}' deactivated."})

        if action == "reactivate":
            user.is_active_member = True
            user.save(update_fields=["is_active_member"])
            AuditLog.objects.create(
                actor=request.user,
                action=f"Reactivated user '{user.username}'",
                target_type="user",
                target_id=user.pk,
            )
            return Response({"detail": f"User '{user.username}' reactivated."})

        if action == "remove":
            org_name = user.organization.name if user.organization else "N/A"
            user.organization = None
            user.is_active_member = False
            user.save(update_fields=["organization", "is_active_member"])
            from apps.roles_permissions.models import UserRole
            UserRole.objects.filter(user=user).delete()
            AuditLog.objects.create(
                actor=request.user,
                action=f"Removed user '{user.username}' from '{org_name}'",
                target_type="user",
                target_id=user.pk,
            )
            return Response({"detail": f"User '{user.username}' removed from organization."})

        if action == "delete":
            from services.deletion import delete_user
            username = user.username
            user_pk = user.pk
            summary = delete_user(user, actor=request.user)
            AuditLog.objects.create(
                actor=request.user,
                action=f"Permanently deleted user '{username}'"
                       + (f" and organization '{summary['organization_deleted']['organization_name']}'"
                          if summary.get("organization_deleted") else ""),
                target_type="user",
                target_id=user_pk,
                details=summary,
            )
            return Response({"detail": summary})


class OwnerTransferOwnershipView(APIView):
    """POST /api/owner/organizations/<pk>/transfer-ownership/ — transfer org ownership."""
    permission_classes = [IsSystemOwner]

    def post(self, request, pk):
        try:
            org = Organization.objects.get(pk=pk)
        except Organization.DoesNotExist:
            return Response({"detail": "Organization not found."}, status=status.HTTP_404_NOT_FOUND)

        new_owner_id = request.data.get("new_owner_id")
        if not new_owner_id:
            return Response({"detail": "new_owner_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            new_owner = User.objects.get(pk=new_owner_id, organization=org, is_system_owner=False)
        except User.DoesNotExist:
            return Response(
                {"detail": "User not found or does not belong to this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        old_owner = org.owner_user
        from services.deletion import transfer_ownership
        transfer_ownership(org, new_owner)

        AuditLog.objects.create(
            actor=request.user,
            action=f"Transferred ownership of '{org.name}' from "
                   f"'{old_owner.username if old_owner else 'none'}' to '{new_owner.username}'",
            target_type="organization",
            target_id=org.pk,
            details={"old_owner_id": old_owner.pk if old_owner else None, "new_owner_id": new_owner.pk},
        )
        return Response({"detail": f"Ownership of '{org.name}' transferred to '{new_owner.username}'."})


class OwnerSubscriptionListView(APIView):
    """GET /api/owner/subscriptions/ — all organization subscriptions."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        subs = OrganizationSubscription.objects.select_related("organization", "plan").all()
        return Response(OrganizationSubscriptionSerializer(subs, many=True).data)


class OwnerSubscriptionManageView(APIView):
    """PATCH /api/owner/subscriptions/<pk>/manage/ — change plan or status."""
    permission_classes = [IsSystemOwner]

    def patch(self, request, pk):
        try:
            sub = OrganizationSubscription.objects.select_related("organization", "plan").get(pk=pk)
        except OrganizationSubscription.DoesNotExist:
            return Response({"detail": "Subscription not found."}, status=status.HTTP_404_NOT_FOUND)

        new_plan_id = request.data.get("plan_id")
        new_status = request.data.get("status")
        changes = []

        if new_plan_id is not None:
            try:
                new_plan = Plan.objects.get(pk=new_plan_id, is_active=True)
            except Plan.DoesNotExist:
                return Response({"detail": "Plan not found."}, status=status.HTTP_400_BAD_REQUEST)

            if new_plan.pk != sub.plan_id:
                old_plan = sub.plan
                sub.plan = new_plan
                action = "upgraded" if new_plan.price > old_plan.price else "downgraded"
                changes.append(f"Plan changed from {old_plan.display_name} to {new_plan.display_name}")
                SubscriptionHistory.objects.create(
                    organization=sub.organization,
                    plan=new_plan,
                    action=action,
                    changed_by=request.user,
                    notes=f"Owner changed plan from {old_plan.display_name} to {new_plan.display_name}",
                )

        if new_status is not None:
            valid_statuses = [c[0] for c in OrganizationSubscription.Status.choices]
            if new_status not in valid_statuses:
                return Response(
                    {"detail": f"Invalid status. Choose from: {', '.join(valid_statuses)}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if new_status != sub.status:
                old_status = sub.get_status_display()
                sub.status = new_status
                new_display = sub.get_status_display()
                changes.append(f"Status changed from {old_status} to {new_display}")
                SubscriptionHistory.objects.create(
                    organization=sub.organization,
                    plan=sub.plan,
                    action=f"status_changed_{new_status}",
                    changed_by=request.user,
                    notes=f"Owner changed status from {old_status} to {new_display}",
                )

        if not changes:
            return Response({"detail": "No changes provided."}, status=status.HTTP_400_BAD_REQUEST)

        sub.save()

        for change in changes:
            AuditLog.objects.create(
                actor=request.user,
                action=f"Subscription for '{sub.organization.name}': {change}",
                target_type="subscription",
                target_id=sub.pk,
            )

        return Response(OrganizationSubscriptionSerializer(sub).data)


class OwnerUserListView(APIView):
    """GET /api/owner/users/ — all non-owner users."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        users = User.objects.filter(is_system_owner=False).select_related(
            "organization", "user_role__role"
        )
        data = []
        for u in users:
            role_name = ""
            try:
                role_name = u.user_role.role.name
            except Exception:
                role_name = u.role
            data.append({
                "id": u.id,
                "username": u.username,
                "email": u.email,
                "phone": u.phone if u.contact_phone_visible else "",
                "organization_name": u.organization.name if u.organization else None,
                "organization_id": u.organization.pk if u.organization else None,
                "role_name": role_name,
                "role": u.role,
                "is_system_owner": u.is_system_owner,
                "is_active_member": u.is_active_member,
                "is_primary_owner": (
                    u.organization is not None and
                    u.organization.owner_user_id == u.pk
                ),
                "date_joined": u.date_joined,
            })
        return Response(data)


class OwnerAuditLogView(APIView):
    """GET /api/owner/audit-logs/ — system audit logs."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        logs = AuditLog.objects.select_related("actor").all()[:100]
        data = []
        for log in logs:
            data.append({
                "id": log.id,
                "actor_username": log.actor.username if log.actor else None,
                "action": log.action,
                "target_type": log.target_type,
                "target_id": log.target_id,
                "details": log.details,
                "created_at": log.created_at,
            })
        return Response(data)


class OwnerEmailLogView(APIView):
    """GET /api/owner/email-logs/ — all sent emails."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        logs = EmailLog.objects.all()[:100]
        return Response(EmailLogSerializer(logs, many=True).data)


class OwnerAnalyticsView(APIView):
    """GET /api/owner/analytics/ — aggregated analytics for the system owner."""
    permission_classes = [IsSystemOwner]

    def get(self, request):
        from apps.matches.models import Match
        from apps.contact.models import ContactRequest

        now = timezone.now()

        # ── Organization analytics ─────────────────────────────────────
        org_qs = Organization.objects.all()
        org_growth = list(
            org_qs.annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        org_analytics = {
            "total": org_qs.count(),
            "active": org_qs.filter(is_active=True).count(),
            "suspended": org_qs.filter(is_active=False).count(),
            "growth": [
                {"month": e["month"].strftime("%Y-%m"), "count": e["count"]}
                for e in org_growth
            ],
        }

        # ── User analytics ─────────────────────────────────────────────
        user_qs = User.objects.filter(is_system_owner=False)
        user_growth = list(
            user_qs.annotate(month=TruncMonth("date_joined"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        users_per_org = list(
            org_qs.annotate(member_count=Count("members"))
            .values("name", "member_count")
            .order_by("-member_count")[:10]
        )
        user_analytics = {
            "total": user_qs.count(),
            "active": user_qs.filter(is_active_member=True).count(),
            "inactive": user_qs.filter(is_active_member=False).count(),
            "growth": [
                {"month": e["month"].strftime("%Y-%m"), "count": e["count"]}
                for e in user_growth
            ],
            "top_orgs_by_members": list(users_per_org),
        }

        # ── Subscription analytics ─────────────────────────────────────
        sub_qs = OrganizationSubscription.objects.all()
        status_dist = list(
            sub_qs.values("status").annotate(count=Count("id")).order_by("status")
        )
        plan_dist = list(
            Plan.objects.annotate(org_count=Count("subscriptions"))
            .values("display_name", "price", "org_count")
            .order_by("-org_count")
        )
        subscription_analytics = {
            "total": sub_qs.count(),
            "by_status": [
                {"status": e["status"], "count": e["count"]} for e in status_dist
            ],
            "by_plan": [
                {
                    "plan": e["display_name"],
                    "price": str(e["price"]),
                    "org_count": e["org_count"],
                }
                for e in plan_dist
            ],
            "orgs_without_subscription": org_qs.filter(subscription__isnull=True).count(),
        }

        # ── Match analytics ────────────────────────────────────────────
        match_qs = Match.objects.all()
        match_by_status = list(
            match_qs.values("status").annotate(count=Count("id")).order_by("status")
        )
        match_growth = list(
            match_qs.annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(count=Count("id"))
            .order_by("month")
        )
        match_analytics = {
            "total": match_qs.count(),
            "by_status": [
                {"status": e["status"], "count": e["count"]} for e in match_by_status
            ],
            "growth": [
                {"month": e["month"].strftime("%Y-%m"), "count": e["count"]}
                for e in match_growth
            ],
        }

        # ── Support analytics ──────────────────────────────────────────
        contact_qs = ContactRequest.objects.all()
        support_analytics = {
            "total_requests": contact_qs.count(),
            "by_status": list(
                contact_qs.values("status").annotate(count=Count("id")).order_by("status")
            ),
        }

        return Response({
            "organizations": org_analytics,
            "users": user_analytics,
            "subscriptions": subscription_analytics,
            "matches": match_analytics,
            "support": support_analytics,
        })
