from django.contrib import admin
from .models import AnalysisJob


@admin.register(AnalysisJob)
class AnalysisJobAdmin(admin.ModelAdmin):
    list_display = ("id", "match", "status", "progress", "created_at")
    list_filter = ("status",)
    readonly_fields = ("created_at", "started_at", "completed_at")
