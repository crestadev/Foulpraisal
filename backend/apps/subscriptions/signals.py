"""
Post-delete signal for Invoice: clean up the PDF file from media storage.
"""
from django.db.models.signals import post_delete
from django.dispatch import receiver

from services.storage import delete_file_field
from .models import Invoice


@receiver(post_delete, sender=Invoice)
def cleanup_invoice_pdf(sender, instance, **kwargs):
    """Remove the invoice PDF file when the Invoice record is deleted."""
    delete_file_field(instance, "pdf_file")
