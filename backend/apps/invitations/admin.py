from django.contrib import admin
from .models import Invitation


@admin.register(Invitation)
class InvitationAdmin(admin.ModelAdmin):
    list_display = ("email", "organization", "role", "status", "invited_by", "created_at", "expires_at")
    list_filter = ("status",)
    search_fields = ("email", "organization__name")
    readonly_fields = ("token", "created_at", "accepted_at")
