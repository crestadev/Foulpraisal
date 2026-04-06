from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.roles_permissions.decorators import permission_required
from apps.roles_permissions.permissions import OrgAccessActive
from apps.owner_portal.pagination import paginate_queryset
from .models import Plan, OrganizationSubscription, SubscriptionHistory
from .serializers import (
    PlanSerializer,
    OrganizationSubscriptionSerializer,
    SubscriptionHistorySerializer,
)
from .services.subscription_service import (
    downgrade_to_free,
    get_usage_info,
)


class PlanListView(APIView):
    """GET /api/subscriptions/plans/ — list available plans."""

    def get(self, request):
        plans = Plan.objects.filter(is_active=True)
        return Response(PlanSerializer(plans, many=True).data)


class MySubscriptionView(APIView):
    """GET /api/subscriptions/me/ — current org subscription (with lazy expiry check)."""

    @permission_required("subscription.view")
    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        try:
            sub = org.subscription
        except OrganizationSubscription.DoesNotExist:
            return Response({"detail": "No subscription."}, status=status.HTTP_404_NOT_FOUND)
        # Lazy expiry check: if premium has expired, downgrade automatically
        sub.check_expiry()
        return Response(OrganizationSubscriptionSerializer(sub).data)


class UpgradeSubscriptionView(APIView):
    """POST /api/subscriptions/upgrade/ — request plan upgrade."""
    permission_classes = [OrgAccessActive]

    @permission_required("subscription.manage")
    def post(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)

        plan_id = request.data.get("plan_id")
        if not plan_id:
            return Response({"detail": "plan_id required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            new_plan = Plan.objects.get(pk=plan_id, is_active=True)
        except Plan.DoesNotExist:
            return Response({"detail": "Plan not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            sub = org.subscription
            old_plan = sub.plan
            sub.plan = new_plan
            sub.status = OrganizationSubscription.Status.ACTIVE
            sub.save()
            action = "upgraded" if new_plan.price > old_plan.price else "changed"
        except OrganizationSubscription.DoesNotExist:
            sub = OrganizationSubscription.objects.create(
                organization=org,
                plan=new_plan,
                status=OrganizationSubscription.Status.ACTIVE,
            )
            action = "created"

        SubscriptionHistory.objects.create(
            organization=org,
            plan=new_plan,
            action=action,
            changed_by=request.user,
        )

        return Response(OrganizationSubscriptionSerializer(sub).data)


class SubscriptionHistoryView(APIView):
    """GET /api/subscriptions/history/ — subscription change log."""

    @permission_required("subscription.view")
    def get(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        history = SubscriptionHistory.objects.filter(organization=org).order_by('-created_at')
        return paginate_queryset(request, history, lambda qs: SubscriptionHistorySerializer(qs, many=True).data)


class CancelSubscriptionView(APIView):
    """POST /api/subscriptions/cancel/ — cancel subscription (downgrade to free immediately)."""
    permission_classes = [OrgAccessActive]

    @permission_required("subscription.manage")
    def post(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        try:
            sub = org.subscription
        except OrganizationSubscription.DoesNotExist:
            return Response({"detail": "No subscription."}, status=status.HTTP_404_NOT_FOUND)

        if sub.plan.name == "free":
            return Response({"detail": "Already on the Free plan."}, status=status.HTTP_400_BAD_REQUEST)

        sub = downgrade_to_free(org, performed_by=request.user, notes="Cancelled by org admin.")
        return Response(OrganizationSubscriptionSerializer(sub).data)


class ToggleAutoRenewView(APIView):
    """POST /api/subscriptions/auto-renew/ — toggle auto-renew on/off."""
    permission_classes = [OrgAccessActive]

    @permission_required("subscription.manage")
    def post(self, request):
        org = request.user.organization
        if not org:
            return Response({"detail": "No organization."}, status=status.HTTP_404_NOT_FOUND)
        try:
            sub = org.subscription
        except OrganizationSubscription.DoesNotExist:
            return Response({"detail": "No subscription."}, status=status.HTTP_404_NOT_FOUND)

        # Allow explicit value or just toggle
        val = request.data.get("auto_renew")
        sub.auto_renew = val if isinstance(val, bool) else not sub.auto_renew
        sub.save(update_fields=["auto_renew", "updated_at"])
        return Response(OrganizationSubscriptionSerializer(sub).data)
