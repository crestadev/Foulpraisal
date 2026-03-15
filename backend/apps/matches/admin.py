from django.contrib import admin
from .models import Match


@admin.register(Match)
class MatchAdmin(admin.ModelAdmin):
    list_display = ("title", "uploaded_by", "status", "created_at")
    list_filter = ("status",)
    search_fields = ("title",)
    readonly_fields = ("created_at", "updated_at")
