from django.contrib import admin
from .models import LiveSession, LiveIncident, LiveTriggerLog, MatchEvent


@admin.register(LiveSession)
class LiveSessionAdmin(admin.ModelAdmin):
    list_display = ["id", "match_name", "source_type", "status", "organization", "created_by", "created_at"]
    list_filter = ["status", "source_type", "source_status"]
    readonly_fields = ["created_at", "updated_at"]


@admin.register(LiveIncident)
class LiveIncidentAdmin(admin.ModelAdmin):
    list_display = ["id", "session", "trigger_type", "status", "ai_label", "created_at"]
    list_filter = ["status", "trigger_type", "final_decision"]
    readonly_fields = ["created_at", "updated_at"]


@admin.register(LiveTriggerLog)
class LiveTriggerLogAdmin(admin.ModelAdmin):
    list_display = ["id", "incident", "detector_version", "created_at"]
    readonly_fields = ["created_at"]


@admin.register(MatchEvent)
class MatchEventAdmin(admin.ModelAdmin):
    list_display = ["id", "live_session", "event_type", "team", "minute", "status", "created_at"]
    list_filter = ["event_type", "status"]
    readonly_fields = ["created_at", "updated_at"]
