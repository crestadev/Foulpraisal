from django.contrib import admin
from .models import EmailLog


@admin.register(EmailLog)
class EmailLogAdmin(admin.ModelAdmin):
    list_display = ("recipient_email", "email_type", "status", "created_at")
    list_filter = ("status", "email_type")
    search_fields = ("recipient_email", "subject")
    readonly_fields = ("created_at",)
