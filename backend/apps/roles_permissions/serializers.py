from rest_framework import serializers
from .models import (
    Permission, Role, UserRole,
    TeamManagerAssignment, AnalystAssignment, RefereeAssignment,
)


class PermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permission
        fields = ("id", "codename", "name", "description")
        read_only_fields = ("id",)


class RoleSerializer(serializers.ModelSerializer):
    permissions = PermissionSerializer(many=True, read_only=True)

    class Meta:
        model = Role
        fields = ("id", "name", "display_name", "description", "is_system_role", "permissions")
        read_only_fields = ("id",)


class RoleListSerializer(serializers.ModelSerializer):
    """Lightweight role serializer without nested permissions."""
    class Meta:
        model = Role
        fields = ("id", "name", "display_name")
        read_only_fields = ("id",)


class UserRoleSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source="role.name", read_only=True)
    role_display_name = serializers.CharField(source="role.display_name", read_only=True)

    class Meta:
        model = UserRole
        fields = ("id", "user", "role", "role_name", "role_display_name")
        read_only_fields = ("id",)


class TeamManagerAssignmentSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    team_name = serializers.CharField(source="team.name", read_only=True)

    class Meta:
        model = TeamManagerAssignment
        fields = ("id", "user", "team", "organization", "username", "team_name", "assigned_at")
        read_only_fields = ("id", "organization", "assigned_at")


class AnalystAssignmentSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    match_title = serializers.CharField(source="match.title", read_only=True)

    class Meta:
        model = AnalystAssignment
        fields = ("id", "user", "match", "organization", "username", "match_title", "assigned_at")
        read_only_fields = ("id", "organization", "assigned_at")


class RefereeAssignmentSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    match_title = serializers.CharField(source="match.title", read_only=True)

    class Meta:
        model = RefereeAssignment
        fields = ("id", "user", "match", "organization", "username", "match_title", "assigned_at")
        read_only_fields = ("id", "organization", "assigned_at")
