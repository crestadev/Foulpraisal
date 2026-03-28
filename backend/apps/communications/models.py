from django.db import models


class EmailLog(models.Model):
    """Audit log for all emails sent through the system."""

    class Status(models.TextChoices):
        SENT = "sent", "Sent"
        FAILED = "failed", "Failed"

    recipient_email = models.EmailField()
    subject = models.CharField(max_length=300)
    email_type = models.CharField(max_length=50)  # e.g. 'invitation', 'notification'
    status = models.CharField(max_length=20, choices=Status.choices)
    error_message = models.TextField(blank=True, default="")
    related_object_type = models.CharField(max_length=50, blank=True, default="")
    related_object_id = models.PositiveIntegerField(null=True, blank=True)
    sent_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    metadata = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.email_type} to {self.recipient_email} ({self.status})"
