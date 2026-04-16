"""
UT-10 - Khalti Payment Validation

Tests that a successful Khalti payment activates a Premium subscription,
that submitting the same payment twice does not activate it again (idempotency),
and that incomplete or invalid payments are correctly rejected.
"""
import tempfile
from unittest.mock import patch
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.subscriptions.models import Plan, OrganizationSubscription, PaymentRecord

VERIFY_URL = "/api/subscriptions/pay/verify/"


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class KhaltiPaymentTests(TestCase):
    """
    UT-10: Khalti Payment Validation

    The Khalti API is mocked so no real HTTP calls are made.
    A test organization on the Free plan is created before each test run.
    The admin user has the 'subscription.manage' permission via the org_admin role.
    """

    @classmethod
    def setUpTestData(cls):
        # Fetch plans already seeded by the database migration
        cls.free_plan, _ = Plan.objects.get_or_create(
            name="free",
            defaults={"display_name": "Free", "upload_limit": 5, "analysis_limit": 5},
        )
        cls.premium_plan, _ = Plan.objects.get_or_create(
            name="premium",
            defaults={"display_name": "Premium", "duration_days": 365},
        )

        # Test organization starts on the Free plan
        cls.org = Organization.objects.create(
            name="Test Club",
            slug="test-club-pay",
            is_active=True,
            access_status="active",
            verification_status="verified",
        )
        OrganizationSubscription.objects.create(
            organization=cls.org,
            plan=cls.free_plan,
            status=OrganizationSubscription.Status.ACTIVE,
        )

        # Admin user who has permission to call the verify endpoint
        admin_role, _ = Role.objects.get_or_create(
            name="org_admin",
            defaults={"display_name": "Organization Admin"},
        )
        cls.admin = User.objects.create_user(
            username="pay_test_admin",
            email="pay_admin@test.com",
            password="Test1234!",
            organization=cls.org,
            is_active_member=True,
        )
        UserRole.objects.create(user=cls.admin, role=admin_role)

    # ------------------------------------------------------------------
    # Helper methods
    # ------------------------------------------------------------------

    def _create_payment(self, pidx="PIDX-001"):
        """Create a payment record in INITIATED state (as if Khalti checkout was opened)."""
        return PaymentRecord.objects.create(
            organization=self.org,
            pidx=pidx,
            amount=100000,
            status=PaymentRecord.Status.INITIATED,
            purchase_order_id="ORDER-001",
            purchase_order_name="Premium Subscription",
        )

    def _verify(self, pidx="PIDX-001"):
        """Call the verify endpoint as the admin user."""
        client = APIClient()
        client.force_authenticate(user=self.admin)
        return client.post(VERIFY_URL, data={"pidx": pidx}, format="json")

    def _khalti_completed(self, pidx="PIDX-001"):
        """Simulated Khalti response for a completed payment."""
        return {
            "success": True,
            "status": "Completed",
            "transaction_id": "TXN-123",
            "raw_response": {"pidx": pidx, "status": "Completed"},
        }

    # ------------------------------------------------------------------
    # Test 1 (Positive) - A completed payment upgrades the org to Premium
    # ------------------------------------------------------------------

    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_completed_payment_activates_premium(self, mock_lookup):
        """Verifying a completed Khalti payment must upgrade the org to Premium."""
        mock_lookup.return_value = self._khalti_completed()
        payment = self._create_payment()

        response = self._verify()

        # Response is success
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["payment_status"], "Completed")
        self.assertIn("activated", response.json()["message"].lower())

        # Subscription in database is now Premium
        sub = OrganizationSubscription.objects.get(organization=self.org)
        self.assertEqual(sub.plan.name, "premium")
        self.assertEqual(sub.status, OrganizationSubscription.Status.ACTIVE)

        # Payment record is marked as applied so it cannot be used again
        payment.refresh_from_db()
        self.assertTrue(payment.applied_to_subscription)
        self.assertEqual(payment.status, PaymentRecord.Status.COMPLETED)

    # ------------------------------------------------------------------
    # Test 2 (Idempotency) - Verifying the same payment twice does not
    #                        extend the subscription a second time
    # ------------------------------------------------------------------

    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_duplicate_verify_does_not_extend_subscription(self, mock_lookup):
        """Calling verify twice with the same pidx must not activate the subscription twice."""
        mock_lookup.return_value = self._khalti_completed()
        self._create_payment()

        # First verify - subscription activated
        self._verify()
        sub = OrganizationSubscription.objects.get(organization=self.org)
        expiry_after_first_call = sub.expires_at

        # Second verify with the same pidx
        response2 = self._verify()
        self.assertEqual(response2.status_code, 200)
        self.assertIn("already verified", response2.json()["message"].lower())

        # Expiry date must be unchanged
        sub.refresh_from_db()
        self.assertEqual(sub.expires_at, expiry_after_first_call)

        # Khalti lookup was only called once, not twice
        mock_lookup.assert_called_once()

    # ------------------------------------------------------------------
    # Test 3 (Negative) - A pending payment must NOT activate the subscription
    # ------------------------------------------------------------------

    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_pending_payment_does_not_activate_subscription(self, mock_lookup):
        """A payment that is still Pending must not upgrade the org to Premium."""
        mock_lookup.return_value = {
            "success": True,
            "status": "Pending",
            "transaction_id": "",
            "raw_response": {"pidx": "PIDX-002", "status": "Pending"},
        }
        self._create_payment(pidx="PIDX-002")

        response = self._verify(pidx="PIDX-002")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["payment_status"], "Pending")
        self.assertIsNone(response.json()["subscription"])

        # Org must remain on the Free plan
        sub = OrganizationSubscription.objects.get(organization=self.org)
        self.assertEqual(sub.plan.name, "free")

    # ------------------------------------------------------------------
    # Test 4 (Negative) - Missing pidx in the request returns 400
    # ------------------------------------------------------------------

    def test_missing_pidx_returns_400(self):
        """Submitting an empty body must return a 400 Bad Request."""
        client = APIClient()
        client.force_authenticate(user=self.admin)
        response = client.post(VERIFY_URL, data={}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertIn("pidx", response.json()["detail"].lower())

    # ------------------------------------------------------------------
    # Test 5 (Negative) - Unknown pidx returns 404
    # ------------------------------------------------------------------

    def test_unknown_pidx_returns_404(self):
        """A pidx that has no matching PaymentRecord must return 404."""
        client = APIClient()
        client.force_authenticate(user=self.admin)
        response = client.post(VERIFY_URL, data={"pidx": "DOES-NOT-EXIST"}, format="json")

        self.assertEqual(response.status_code, 404)

    # ------------------------------------------------------------------
    # Test 6 (Negative) - Khalti API failure returns 502
    # ------------------------------------------------------------------

    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_khalti_api_failure_returns_502(self, mock_lookup):
        """If the Khalti lookup API is down, the endpoint must return 502."""
        mock_lookup.return_value = {"success": False, "error": "Khalti service unavailable"}
        self._create_payment(pidx="PIDX-003")

        response = self._verify(pidx="PIDX-003")

        self.assertEqual(response.status_code, 502)
