# core/api/serializers/invites.py
from rest_framework import serializers
from core.models import OrganisationInvite, OrganisationMember


class OrganisationInviteSerializer(serializers.ModelSerializer):
    """Serializer for OrganisationInvite model (read)."""
    invited_by_name = serializers.SerializerMethodField()
    organisation_name = serializers.CharField(source="organisation.name", read_only=True)

    class Meta:
        model = OrganisationInvite
        fields = [
            "id",
            "organisation",
            "organisation_name",
            "email",
            "role",
            "token",
            "status",
            "invited_by",
            "invited_by_name",
            "created_at",
            "expires_at",
        ]
        read_only_fields = ["id", "token", "created_at", "invited_by", "invited_by_name", "organisation_name"]

    def get_invited_by_name(self, obj):
        if obj.invited_by:
            return obj.invited_by.get_full_name() or obj.invited_by.username
        return None


class InviteUserSerializer(serializers.Serializer):
    """Serializer for creating an organisation invite."""
    email = serializers.EmailField()
    role = serializers.ChoiceField(
        choices=[
            ("MANAGER", "Manager"),
            ("COACH", "Coach"),
            ("REFEREE", "Referee"),
            ("ANALYST", "Analyst"),
        ]
    )


class AcceptInviteSerializer(serializers.Serializer):
    """Serializer for accepting an invite."""
    token = serializers.UUIDField()
    # Optional fields for new user registration
    username = serializers.CharField(max_length=150, required=False)
    password = serializers.CharField(min_length=8, write_only=True, required=False)
    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)


class ResendInviteSerializer(serializers.Serializer):
    """Serializer for resending an invite."""
    invite_id = serializers.IntegerField()
