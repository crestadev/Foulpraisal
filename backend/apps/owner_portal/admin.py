from django.contrib import admin
from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("actor", "action", "target_type", "created_at")
    list_filter = ("action", "target_type")
    readonly_fields = ("created_at",)
