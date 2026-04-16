"""
UT-11 - Contact Reply Authorization

Tests that only authorized users can reply to a support thread:
  - The original sender can reply to their own thread
  - An org admin from the same organization can reply
  - A user from a different organization is rejected (403)
  - An unauthenticated request is rejected (401)
  - Replying to a closed thread is rejected (400)
"""
import tempfile
from unittest.mock import patch
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.contact.models import ContactRequest


def reply_url(pk):
    return f"/api/contact/requests/{pk}/reply/"


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class ContactReplyAuthorizationTests(TestCase):
    """
    UT-11: Contact Reply Authorization

    One organization and one outside user are set up.
    A contact thread is created by the sender (member of the org).
    Each test checks whether a specific user can or cannot reply.
    """

    @classmethod
    def setUpTestData(cls):
        # Roles
        cls.admin_role, _ = Role.objects.get_or_create(
            name="org_admin", defaults={"display_name": "Organization Admin"}
        )
        cls.analyst_role, _ = Role.objects.get_or_create(
            name="analyst", defaults={"display_name": "Analyst"}
        )

        # Organization
        cls.org = Organization.objects.create(
            name="Test Club",
            slug="test-club-reply",
            is_active=True,
            access_status="active",
            verification_status="verified",
        )
        cls.other_org = Organization.objects.create(
            name="Other Club",
            slug="other-club-reply",
            is_active=True,
            access_status="active",
        )

        # The user who submits the original contact request (sender)
        cls.sender = User.objects.create_user(
            username="contact_sender",
            email="sender@test.com",
            password="Test1234!",
            organization=cls.org,
            is_active_member=True,
        )
        UserRole.objects.create(user=cls.sender, role=cls.analyst_role)

        # Org admin of the same organization — authorized to reply
        cls.org_admin = User.objects.create_user(
            username="contact_admin",
            email="contact_admin@test.com",
            password="Test1234!",
            organization=cls.org,
            is_active_member=True,
        )
        UserRole.objects.create(user=cls.org_admin, role=cls.admin_role)

        # User from a completely different organization — NOT authorized
        cls.outsider = User.objects.create_user(
            username="contact_outsider",
            email="outsider@test.com",
            password="Test1234!",
            organization=cls.other_org,
            is_active_member=True,
        )
        UserRole.objects.create(user=cls.outsider, role=cls.analyst_role)

        # System owner — authorized to reply to anything
        cls.system_owner = User.objects.create_user(
            username="contact_sysowner",
            email="sysowner@test.com",
            password="Test1234!",
            is_system_owner=True,
        )

    def _create_thread(self, status=ContactRequest.Status.OPEN):
        """Create a contact thread submitted by the sender."""
        return ContactRequest.objects.create(
            sender=self.sender,
            sender_name="Test Sender",
            sender_email="sender@test.com",
            sender_role="analyst",
            sender_organization=self.org,
            target_type=ContactRequest.TargetType.ORG_ADMIN,
            category="other_org",
            subject="Test subject",
            message="Test message",
            status=status,
        )

    def _post_reply(self, user, thread_pk, message="Test reply"):
        """Send a reply as the given user."""
        client = APIClient()
        client.force_authenticate(user=user)
        return client.post(
            reply_url(thread_pk),
            data={"message": message},
            format="json",
        )

    # ------------------------------------------------------------------
    # Test 1 (Positive) - The original sender can reply to their own thread
    # ------------------------------------------------------------------

    @patch("apps.contact.services.notification_service.send_reply_notification")
    def test_sender_can_reply(self, mock_notify):
        """The user who created the thread must be allowed to reply."""
        thread = self._create_thread()
        response = self._post_reply(self.sender, thread.pk)
        self.assertEqual(response.status_code, 201)

    # ------------------------------------------------------------------
    # Test 2 (Positive) - An org admin from the same org can reply
    # ------------------------------------------------------------------

    @patch("apps.contact.services.notification_service.send_reply_notification")
    def test_org_admin_can_reply(self, mock_notify):
        """An org admin belonging to the same organization must be allowed to reply."""
        thread = self._create_thread()
        response = self._post_reply(self.org_admin, thread.pk)
        self.assertEqual(response.status_code, 201)

    # ------------------------------------------------------------------
    # Test 3 (Positive) - System owner can reply to any thread
    # ------------------------------------------------------------------

    @patch("apps.contact.services.notification_service.send_reply_notification")
    def test_system_owner_can_reply(self, mock_notify):
        """The system owner must be able to reply to any thread."""
        thread = self._create_thread()
        response = self._post_reply(self.system_owner, thread.pk)
        self.assertEqual(response.status_code, 201)

    # ------------------------------------------------------------------
    # Test 4 (Negative) - A user from a different org is rejected
    # ------------------------------------------------------------------

    @patch("apps.contact.services.notification_service.send_reply_notification")
    def test_outsider_cannot_reply(self, mock_notify):
        """A user from a different organization must be rejected with 403."""
        thread = self._create_thread()
        response = self._post_reply(self.outsider, thread.pk)
        self.assertEqual(response.status_code, 403)
        self.assertIn("permission", response.json()["detail"].lower())

    # ------------------------------------------------------------------
    # Test 5 (Negative) - Unauthenticated user is rejected
    # ------------------------------------------------------------------

    def test_unauthenticated_user_cannot_reply(self):
        """A request with no authentication token must be rejected with 401."""
        thread = self._create_thread()
        client = APIClient()  # no force_authenticate
        response = client.post(
            reply_url(thread.pk),
            data={"message": "I should not be allowed"},
            format="json",
        )
        self.assertEqual(response.status_code, 401)

    # ------------------------------------------------------------------
    # Test 6 (Negative) - Replying to a CLOSED thread is rejected
    # ------------------------------------------------------------------

    @patch("apps.contact.services.notification_service.send_reply_notification")
    def test_cannot_reply_to_closed_thread(self, mock_notify):
        """Replying to a thread that is already CLOSED must be rejected with 400."""
        thread = self._create_thread(status=ContactRequest.Status.CLOSED)
        response = self._post_reply(self.sender, thread.pk)
        self.assertEqual(response.status_code, 400)
