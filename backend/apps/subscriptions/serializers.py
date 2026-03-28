from rest_framework import serializers
from .models import Plan, PlanFeature, PlanFeatureMapping, OrganizationSubscription, SubscriptionHistory, PaymentRecord, Invoice


class PlanFeatureSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlanFeature
        fields = ("id", "codename", "name", "description")


class PlanSerializer(serializers.ModelSerializer):
    features = serializers.SerializerMethodField()

    class Meta:
        model = Plan
        fields = (
            "id", "name", "display_name", "description", "price", "is_default",
            "duration_days", "upload_limit", "features",
        )
        read_only_fields = ("id",)

    def get_features(self, obj):
        codenames = obj.features.values_list("feature__codename", flat=True)
        return list(codenames)


class OrganizationSubscriptionSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    plan_name = serializers.CharField(source="plan.display_name", read_only=True)
    plan_price = serializers.DecimalField(
        source="plan.price", max_digits=10, decimal_places=2, read_only=True
    )
    plan_features = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    usage_info = serializers.SerializerMethodField()

    class Meta:
        model = OrganizationSubscription
        fields = (
            "id", "organization", "organization_name", "plan", "plan_name",
            "plan_price", "status", "started_at", "expires_at", "updated_at",
            "plan_features", "member_count", "usage_info",
        )
        read_only_fields = ("id", "organization", "started_at")

    def get_plan_features(self, obj):
        return list(obj.plan.features.values_list("feature__codename", flat=True))

    def get_member_count(self, obj):
        return obj.organization.members.count()

    def get_usage_info(self, obj):
        from apps.subscriptions.services.subscription_service import get_usage_info
        return get_usage_info(obj.organization)


class SubscriptionHistorySerializer(serializers.ModelSerializer):
    plan_name = serializers.CharField(source="plan.display_name", read_only=True)
    changed_by_username = serializers.CharField(source="changed_by.username", read_only=True)

    class Meta:
        model = SubscriptionHistory
        fields = ("id", "plan", "plan_name", "action", "changed_by_username", "notes", "created_at")
        read_only_fields = ("id", "created_at")


class PaymentRecordSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    created_by_username = serializers.CharField(source="created_by.username", read_only=True)

    class Meta:
        model = PaymentRecord
        fields = (
            "id", "organization", "organization_name", "gateway",
            "purchase_order_id", "purchase_order_name", "pidx",
            "transaction_id", "amount", "status",
            "created_by", "created_by_username",
            "created_at", "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class InvoiceSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    amount_display = serializers.SerializerMethodField()
    has_pdf = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = (
            "id", "organization", "organization_name", "invoice_number",
            "billed_to_email", "plan_name", "amount", "amount_display",
            "currency", "payment_method", "transaction_reference",
            "subscription_start", "subscription_end", "status",
            "has_pdf", "issued_at",
        )
        read_only_fields = ("id", "issued_at")

    def get_amount_display(self, obj):
        return f"Rs. {obj.amount / 100:,.2f}"

    def get_has_pdf(self, obj):
        return bool(obj.pdf_file and obj.pdf_file.name)
