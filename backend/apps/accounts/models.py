from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """
    Custom user with a role field for future role-based dashboards.
    """

    class Role(models.TextChoices):
        ADMIN = "admin", "Administrator"
        REFEREE = "referee", "Referee"
        ANALYST = "analyst", "Analyst"

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.ANALYST,
    )

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"
