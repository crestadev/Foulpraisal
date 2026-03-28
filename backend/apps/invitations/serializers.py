from rest_framework import serializers
from .models import Invitation


class InvitationSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    role_name = serializers.CharField(source="role.display_name", read_only=True)
    invited_by_username = serializers.CharField(source="invited_by.username", read_only=True)

    class Meta:
        model = Invitation
        fields = (
            "id", "organization", "organization_name", "email", "name",
            "role", "role_name", "invited_by", "invited_by_username",
            "status", "expires_at", "accepted_at", "created_at",
        )
        read_only_fields = (
            "id", "organization", "invited_by", "status",
            "expires_at", "accepted_at", "created_at",
        )


class CreateInvitationSerializer(serializers.Serializer):
    email = serializers.EmailField()
    name = serializers.CharField(max_length=150, required=False, default="")
    role_id = serializers.IntegerField()


class AcceptInvitationSerializer(serializers.Serializer):
    """Fields the invited user must fill in to create their account."""
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(min_length=8)
    password_confirm = serializers.CharField()

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("password_confirm"):
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        return attrs


class InvitationTokenInfoSerializer(serializers.ModelSerializer):
    """Read-only info shown to the invited user before they accept."""
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    organization_logo = serializers.SerializerMethodField()
    role_name = serializers.CharField(source="role.display_name", read_only=True)

    class Meta:
        model = Invitation
        fields = ("id", "email", "name", "organization_name", "organization_logo", "role_name", "expires_at")

    def get_organization_logo(self, obj):
        if obj.organization and obj.organization.logo:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.organization.logo.url)
            return obj.organization.logo.url
        return None


class VerifyOTPSerializer(serializers.Serializer):
    """OTP code submitted by the invited user."""
    otp = serializers.CharField(min_length=6, max_length=6)

    def validate_otp(self, value):
        if not value.isdigit():
            raise serializers.ValidationError("OTP must be 6 digits.")
        return value


class ResendOTPSerializer(serializers.Serializer):
    """Marker serializer for resend OTP — no fields needed."""
    pass
