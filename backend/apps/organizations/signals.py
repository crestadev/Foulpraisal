"""
Signals that guarantee Organization media files are cleaned up on
deletion and on field replacement.
"""
import logging

from django.db.models.signals import post_delete, pre_save
from django.dispatch import receiver

from services.storage import delete_file_field

logger = logging.getLogger(__name__)


@receiver(post_delete, sender="organizations.Organization")
def cleanup_org_logo_on_delete(sender, instance, **kwargs):
    """Remove logo file when an Organization is deleted."""
    delete_file_field(instance, "logo")


@receiver(pre_save, sender="organizations.Organization")
def cleanup_old_logo_on_replace(sender, instance, **kwargs):
    """Remove old logo file when it is replaced with a new one."""
    if not instance.pk:
        return  # new object, nothing to clean

    try:
        old = sender.objects.get(pk=instance.pk)
    except sender.DoesNotExist:
        return

    old_logo = old.logo.name if old.logo else None
    new_logo = instance.logo.name if instance.logo else None

    if old_logo and old_logo != new_logo:
        delete_file_field(old, "logo")
