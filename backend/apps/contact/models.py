from django.db import models
from django.conf import settings


class ContactRequest(models.Model):
    """
    A contact/support message submitted through the platform.
    Supports two target types: organization admin (internal) and product support (Foulpraisal).
    """

    class TargetType(models.TextChoices):
        ORG_ADMIN = "ORG_ADMIN", "Organization Admin"
        PRODUCT_SUPPORT = "PRODUCT_SUPPORT", "Product Support"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        RESOLVED = "RESOLVED", "Resolved"
        CLOSED = "CLOSED", "Closed"

    # ── Category choices ─────────────────────────────
    class OrgCategory(models.TextChoices):
        MATCH_ASSIGNMENT = "match_assignment", "Match Assignment Issue"
        ACCESS_PROBLEM = "access_problem", "Access Problem"
        REVIEW_WORKFLOW = "review_workflow", "Review Workflow Issue"
        INTERNAL_COORDINATION = "internal_coordination", "Internal Coordination"
        ORG_SUPPORT = "org_support", "Organization-Specific Support"
        OTHER_ORG = "other_org", "Other"

    class SupportCategory(models.TextChoices):
        TECHNICAL_BUG = "technical_bug", "Technical Bug"
        INVITE_EMAIL = "invite_email", "Invite / Email Issue"
        DASHBOARD_MATCH = "dashboard_match", "Dashboard / Match Issue"
        FOUL_REVIEW = "foul_review", "Foul Review Issue"
        ACCOUNT_PROBLEM = "account_problem", "Account Problem"
        SUBSCRIPTION = "subscription", "Subscription Question"
        BILLING = "billing", "Billing Issue"
        FEATURE_REQUEST = "feature_request", "Feature Request"
        ESCALATION = "escalation", "Escalation from Organization Support"
        OTHER_SUPPORT = "other_support", "Other"

    # ── Sender info ──────────────────────────────────
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="contact_requests",
    )
    sender_name = models.CharField(max_length=150)
    sender_email = models.EmailField()
    sender_role = models.CharField(max_length=50, blank=True, default="")
    sender_organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="contact_requests",
    )

    # ── Message ──────────────────────────────────────
    target_type = models.CharField(max_length=20, choices=TargetType.choices)
    category = models.CharField(max_length=30)
    subject = models.CharField(max_length=200)
    message = models.TextField()

    # ── Status tracking ──────────────────────────────
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.OPEN)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"[{self.target_type}] {self.subject} — {self.sender_name}"


class ContactReply(models.Model):
    """
    A reply to a ContactRequest, forming a conversation thread.
    Can be from System Owner, Org Admin, or the original sender.
    """
    request = models.ForeignKey(
        ContactRequest,
        on_delete=models.CASCADE,
        related_name="replies",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="contact_replies",
    )
    author_name = models.CharField(max_length=150)
    author_role = models.CharField(max_length=50, blank=True, default="")
    message = models.TextField()
    email_sent = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"Reply by {self.author_name} on '{self.request.subject}'"
