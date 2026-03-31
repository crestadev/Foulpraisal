from django.conf import settings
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
    Application-level role: system_owner, org_admin, match_official (referee), analyst.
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


class TeamManagerAssignment(models.Model):
    """
    Assigns a team_manager user to a specific team.
    A team manager can be assigned to multiple teams.
    Org Admin manages these assignments.
    """
    user = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="managed_teams",
    )
    team = models.ForeignKey(
        "matches.Team",
        on_delete=models.CASCADE,
        related_name="manager_assignments",
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="team_manager_assignments",
    )
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "team")
        verbose_name = "team manager assignment"
        verbose_name_plural = "team manager assignments"

    def __str__(self):
        return f"{self.user.username} → {self.team.name}"


class AuditLog(models.Model):
    """
    Audit trail for sensitive actions — publish, sync, review, delete,
    archive, role changes, membership changes.
    """

    class Action(models.TextChoices):
        MATCH_VISIBILITY_CHANGE = "match_visibility_change", "Match Visibility Change"
        MATCH_ARCHIVE = "match_archive", "Match Archived"
        MATCH_RESTORE = "match_restore", "Match Restored"
        MATCH_DELETE = "match_delete", "Match Deleted"
        MATCH_SYNC = "match_sync", "Match Live Sync"
        MATCH_SAVE_VIDEO = "match_save_video", "Save Video to Match"
        FOUL_DECISION_CHANGE = "foul_decision_change", "Foul Decision Change"
        INCIDENT_DELETE = "incident_delete", "Incident Deleted"
        TEAM_DELETE = "team_delete", "Team Deleted"
        SESSION_DELETE = "session_delete", "Session Deleted"
        ROLE_CHANGE = "role_change", "Role Assignment Change"
        MEMBER_INVITE = "member_invite", "Member Invited"
        MEMBER_REMOVE = "member_remove", "Member Removed"

    action = models.CharField(max_length=40, choices=Action.choices, db_index=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="audit_logs",
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name="audit_logs",
    )
    target_type = models.CharField(
        max_length=60, blank=True,
        help_text="e.g. 'Match', 'Team', 'LiveSession', 'User'",
    )
    target_id = models.PositiveIntegerField(null=True, blank=True)
    target_label = models.CharField(
        max_length=200, blank=True,
        help_text="Human-readable target label, e.g. match title.",
    )
    old_state = models.JSONField(
        null=True, blank=True,
        help_text="Snapshot of relevant fields before the action.",
    )
    new_state = models.JSONField(
        null=True, blank=True,
        help_text="Snapshot of relevant fields after the action.",
    )
    metadata = models.JSONField(
        null=True, blank=True,
        help_text="Extra context / details about the action.",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "audit log"
        verbose_name_plural = "audit logs"

    def __str__(self):
        actor_name = self.actor.username if self.actor else "system"
        return f"[{self.action}] by {actor_name} on {self.target_type}#{self.target_id}"
