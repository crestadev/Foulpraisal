from django.db import models


class Permission(models.Model):
    """
    A granular permission, e.g. 'matches.create', 'members.invite'.
    """
    codename = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["codename"]

    def __str__(self):
        return self.codename


class Role(models.Model):
    """
    Application-level role: system_owner, org_admin, referee, coach, analyst.
    """
    name = models.CharField(max_length=50, unique=True)
    display_name = models.CharField(max_length=100)
    description = models.TextField(blank=True, default="")
    is_system_role = models.BooleanField(
        default=False,
        help_text="If True, this role is global (e.g. system_owner) and not org-scoped.",
    )
    permissions = models.ManyToManyField(
        Permission,
        through="RolePermission",
        related_name="roles",
        blank=True,
    )

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.display_name


class RolePermission(models.Model):
    """Explicit mapping between a role and a permission."""
    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name="role_permissions")
    permission = models.ForeignKey(Permission, on_delete=models.CASCADE, related_name="role_permissions")

    class Meta:
        unique_together = ("role", "permission")

    def __str__(self):
        return f"{self.role.name} → {self.permission.codename}"


class UserRole(models.Model):
    """
    Assigns a user a role within their organization.
    One user has exactly one role per organization.
    """
    user = models.OneToOneField(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="user_role",
    )
    role = models.ForeignKey(Role, on_delete=models.PROTECT, related_name="user_roles")

    class Meta:
        verbose_name = "user role assignment"
        verbose_name_plural = "user role assignments"

    def __str__(self):
        return f"{self.user.username} → {self.role.display_name}"
