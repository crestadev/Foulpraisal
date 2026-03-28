from rest_framework import serializers
from .models import EmailLog


class EmailLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmailLog
        fields = (
            "id", "recipient_email", "subject", "email_type",
            "status", "error_message", "metadata", "created_at",
        )
        read_only_fields = fields
