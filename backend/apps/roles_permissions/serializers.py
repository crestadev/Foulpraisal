from rest_framework import serializers
from .models import Permission, Role, RolePermission, UserRole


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
