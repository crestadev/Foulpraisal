from django.db.models.signals import post_save
from django.dispatch import receiver
from django.contrib.auth.models import User
from .models import UserProfile, Organisation

@receiver(post_save, sender=User)
def ensure_profile(sender, instance: User, **kwargs):
    # Create a default org if none exists
    org = Organisation.objects.first()
    if org is None:
        org = Organisation.objects.create(name="Default Organisation", plan="FREE")

    # Ensure profile exists (covers old users too)
    UserProfile.objects.get_or_create(user=instance, defaults={"organisation": org})
