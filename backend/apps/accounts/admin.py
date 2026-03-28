from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "organization", "is_system_owner", "is_active_member", "is_staff")
    list_filter = ("is_system_owner", "is_active_member", "is_staff", "is_active", "organization")
    fieldsets = BaseUserAdmin.fieldsets + (
        ("Organization & Role", {"fields": ("organization", "role", "is_system_owner", "is_active_member")}),
    )
    add_fieldsets = BaseUserAdmin.add_fieldsets + (
        ("Organization & Role", {"fields": ("organization", "role", "is_system_owner")}),
    )
