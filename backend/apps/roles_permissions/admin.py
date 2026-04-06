from django.contrib import admin
from .models import (
    Permission, Role, RolePermission, UserRole,
    TeamManagerAssignment, AnalystAssignment, RefereeAssignment,
)


@admin.register(Permission)
class PermissionAdmin(admin.ModelAdmin):
    list_display = ("codename", "name")
    search_fields = ("codename", "name")


class RolePermissionInline(admin.TabularInline):
    model = RolePermission
    extra = 1


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ("name", "display_name", "is_system_role")
    list_filter = ("is_system_role",)
    inlines = [RolePermissionInline]


@admin.register(UserRole)
class UserRoleAdmin(admin.ModelAdmin):
    list_display = ("user", "role")
    list_filter = ("role",)
    search_fields = ("user__username",)


@admin.register(TeamManagerAssignment)
class TeamManagerAssignmentAdmin(admin.ModelAdmin):
    list_display = ("user", "team", "organization", "assigned_at")
    list_filter = ("organization",)


@admin.register(AnalystAssignment)
class AnalystAssignmentAdmin(admin.ModelAdmin):
    list_display = ("user", "match", "organization", "assigned_at")
    list_filter = ("organization",)


@admin.register(RefereeAssignment)
class RefereeAssignmentAdmin(admin.ModelAdmin):
    list_display = ("user", "match", "organization", "assigned_at")
    list_filter = ("organization",)
