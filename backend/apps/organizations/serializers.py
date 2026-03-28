from rest_framework import serializers
from .models import Organization, OrganizationVerificationRequest


class OrganizationSerializer(serializers.ModelSerializer):
    member_count = serializers.SerializerMethodField()
    owner_username = serializers.CharField(source="owner_user.username", read_only=True, default=None)

    class Meta:
        model = Organization
        fields = (
            "id", "name", "slug", "logo", "is_active",
            "verification_status", "access_status",
            "submitted_for_verification_at", "verified_at", "rejection_reason",
            "contact_email", "contact_phone", "contact_address",
            "member_count", "owner_user", "owner_username",
            "created_at", "updated_at",
        )
        read_only_fields = (
            "id", "slug", "is_active",
            "verification_status", "access_status",
            "submitted_for_verification_at", "verified_at", "rejection_reason",
            "owner_user", "owner_username", "created_at", "updated_at",
        )

    def get_member_count(self, obj):
        return obj.members.count()


class OrganizationCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ("id", "name", "slug")
        read_only_fields = ("id",)


class VerificationSubmitSerializer(serializers.ModelSerializer):
    """Validates the org admin's verification submission form."""

    website = serializers.URLField(required=False, allow_blank=True, max_length=300)
    contact_phone = serializers.CharField(required=False, allow_blank=True, max_length=30)
    address = serializers.CharField(required=False, allow_blank=True, max_length=300)
    notes = serializers.CharField(required=False, allow_blank=True)

    class Meta:
        model = OrganizationVerificationRequest
        fields = (
            "organization_type", "contact_email", "contact_phone",
            "address", "website", "proof_document", "notes",
        )

    def validate_proof_document(self, value):
        allowed = {
            "application/pdf",
            "image/jpeg",
            "image/png",
            "image/webp",
        }
        if value.content_type not in allowed:
            raise serializers.ValidationError(
                "Only PDF, JPG, PNG, and WebP files are allowed."
            )
        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("File must be smaller than 5 MB.")
        return value


class VerificationRequestSerializer(serializers.ModelSerializer):
    """Read serializer for verification requests (used by both org admin and owner)."""
    submitted_by_username = serializers.CharField(
        source="submitted_by.username", read_only=True, default=None,
    )
    reviewed_by_username = serializers.CharField(
        source="reviewed_by.username", read_only=True, default=None,
    )
    organization_name = serializers.CharField(
        source="organization.name", read_only=True,
    )
    proof_document_url = serializers.SerializerMethodField()

    class Meta:
        model = OrganizationVerificationRequest
        fields = (
            "id", "organization", "organization_name",
            "submitted_by", "submitted_by_username",
            "organization_type", "contact_email", "contact_phone",
            "address", "website", "proof_document_url", "notes",
            "status", "review_note",
            "reviewed_by", "reviewed_by_username", "reviewed_at",
            "created_at", "updated_at",
        )
        read_only_fields = fields

    def get_proof_document_url(self, obj):
        if obj.proof_document and obj.proof_document.name:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.proof_document.url)
            return obj.proof_document.url
        return None
