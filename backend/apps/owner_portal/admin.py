from django.contrib import admin
from apps.roles_permissions.models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("actor", "action", "target_type", "target_label", "created_at")
    list_filter = ("action", "target_type")
    readonly_fields = ("created_at",)
