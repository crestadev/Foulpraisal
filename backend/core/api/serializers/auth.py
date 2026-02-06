# core/api/serializers/auth.py
from django.contrib.auth import get_user_model
from rest_framework import serializers
from core.models import Organisation, OrganisationMember

User = get_user_model()


class RegisterOrganisationSerializer(serializers.Serializer):
    """Serializer for registering a new organisation with admin user."""
    organisation_name = serializers.CharField(max_length=255)
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

    def create(self, validated_data):
        organisation = Organisation.objects.create(
            name=validated_data["organisation_name"]
        )

        user = User.objects.create_user(
            username=validated_data["username"],
            email=validated_data["email"],
            password=validated_data["password"],
        )

        OrganisationMember.objects.create(
            user=user,
            organisation=organisation,
            role="ORG_ADMIN",
        )

        return user, organisation


class CurrentUserSerializer(serializers.Serializer):
    """Serializer for current user details."""
    id = serializers.IntegerField()
    username = serializers.CharField()
    email = serializers.EmailField()
    role = serializers.CharField()
    organisation = serializers.DictField()
