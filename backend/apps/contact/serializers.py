from rest_framework import serializers
from .models import ContactRequest, ContactReply


# ── Valid category values per target type ────────────────────
ORG_CATEGORIES = {c.value for c in ContactRequest.OrgCategory}
SUPPORT_CATEGORIES = {c.value for c in ContactRequest.SupportCategory}


class ContactRequestCreateSerializer(serializers.Serializer):
    """
    Validate & create a contact request.
    Backend auto-fills sender info from the authenticated user when present.
    """
    target_type = serializers.ChoiceField(choices=ContactRequest.TargetType.choices)
    category = serializers.CharField(max_length=30)
    subject = serializers.CharField(max_length=200)
    message = serializers.CharField()

    # Only required for guests (unauthenticated)
    name = serializers.CharField(max_length=150, required=False)
    email = serializers.EmailField(required=False)

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        is_authed = user and user.is_authenticated

        target = attrs["target_type"]
        category = attrs["category"]

        # Guests can only contact product support
        if not is_authed and target != ContactRequest.TargetType.PRODUCT_SUPPORT:
            raise serializers.ValidationError(
                {"target_type": "Guests can only contact Foulpraisal Support."}
            )

        # Guests must provide name + email
        if not is_authed:
            if not attrs.get("name"):
                raise serializers.ValidationError({"name": "This field is required."})
            if not attrs.get("email"):
                raise serializers.ValidationError({"email": "This field is required."})

        # ORG_ADMIN target requires org membership
        if target == ContactRequest.TargetType.ORG_ADMIN:
            if not is_authed or not getattr(user, "organization_id", None):
                raise serializers.ValidationError(
                    {"target_type": "You must belong to an organization to contact an org admin."}
                )

        # Validate category against target type
        if target == ContactRequest.TargetType.ORG_ADMIN:
            if category not in ORG_CATEGORIES:
                raise serializers.ValidationError(
                    {"category": f"Invalid category for organization contact. Valid: {sorted(ORG_CATEGORIES)}"}
                )
        else:
            if category not in SUPPORT_CATEGORIES:
                raise serializers.ValidationError(
                    {"category": f"Invalid category for product support. Valid: {sorted(SUPPORT_CATEGORIES)}"}
                )

        return attrs

    def create(self, validated_data):
        request = self.context["request"]
        user = getattr(request, "user", None)
        is_authed = user and user.is_authenticated

        sender_name = validated_data.pop("name", None)
        sender_email = validated_data.pop("email", None)

        if is_authed:
            sender_name = sender_name or user.get_full_name() or user.username
            sender_email = sender_email or user.email
            role_name = ""
            try:
                role_name = user.user_role.role.name
            except Exception:
                role_name = getattr(user, "role", "")

            return ContactRequest.objects.create(
                sender=user,
                sender_name=sender_name,
                sender_email=sender_email,
                sender_role=role_name,
                sender_organization=user.organization,
                **validated_data,
            )
        else:
            return ContactRequest.objects.create(
                sender_name=sender_name,
                sender_email=sender_email,
                **validated_data,
            )


class ContactRequestSerializer(serializers.ModelSerializer):
    """Read-only serializer for listing contact requests."""
    sender_organization_name = serializers.CharField(
        source="sender_organization.name", read_only=True, default=None,
    )

    class Meta:
        model = ContactRequest
        fields = (
            "id",
            "sender_name",
            "sender_email",
            "sender_role",
            "sender_organization",
            "sender_organization_name",
            "target_type",
            "category",
            "subject",
            "message",
            "status",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class ContactRequestStatusSerializer(serializers.Serializer):
    """For owner/admin to update status of a contact request."""
    status = serializers.ChoiceField(choices=ContactRequest.Status.choices)


class ContactReplySerializer(serializers.ModelSerializer):
    """Read-only serializer for listing replies."""

    class Meta:
        model = ContactReply
        fields = (
            "id", "author_name", "author_role", "message",
            "email_sent", "created_at",
        )
        read_only_fields = fields


class ContactReplyCreateSerializer(serializers.Serializer):
    """Validates reply creation."""
    message = serializers.CharField(min_length=1)


class ContactRequestDetailSerializer(serializers.ModelSerializer):
    """Contact request with replies included."""
    sender_organization_name = serializers.CharField(
        source="sender_organization.name", read_only=True, default=None,
    )
    replies = ContactReplySerializer(many=True, read_only=True)

    class Meta:
        model = ContactRequest
        fields = (
            "id",
            "sender_name", "sender_email", "sender_role",
            "sender_organization", "sender_organization_name",
            "target_type", "category", "subject", "message",
            "status", "created_at", "updated_at",
            "replies",
        )
        read_only_fields = fields
