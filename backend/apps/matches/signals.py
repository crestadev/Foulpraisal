"""
Post-delete signal for Match: remove the uploaded video file from disk
when a Match record is deleted by cascade or direct deletion.
"""
from django.db.models.signals import post_delete
from django.dispatch import receiver

from services.storage import delete_file_field


@receiver(post_delete, sender="matches.Match")
def cleanup_match_video_on_delete(sender, instance, **kwargs):
    """Remove the uploaded match video when the Match row is deleted."""
    delete_file_field(instance, "video")
