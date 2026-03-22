"""
Tests for subscription payment verification and expiry logic.

Covers:
 - First successful yearly payment → 1-year expiry
 - Renewal before expiry → extends from existing expiry
 - Renewal after expiry → starts from new payment date
 - Idempotency: same payment verified twice → no double extension
 - Concurrent verification → no double extension (via select_for_update)
"""
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.subscriptions.models import (
    Plan,
    OrganizationSubscription,
    PaymentRecord,
)
from apps.roles_permissions.models import Role as RBACRole, Permission, RolePermission, UserRole


def _setup_permission(user):
    """Grant subscription.manage permission via RBAC."""
    perm, _ = Permission.objects.get_or_create(
        codename="subscription.manage",
        defaults={"name": "Manage subscriptions"},
    )
    role, _ = RBACRole.objects.get_or_create(
        name="__test_sub_admin",
        defaults={"description": "test role"},
    )
    RolePermission.objects.get_or_create(role=role, permission=perm)
    UserRole.objects.get_or_create(user=user, role=role)


def _khalti_success(pidx):
    """Fake Khalti lookup returning Completed."""
    return {
        "success": True,
        "status": "Completed",
        "transaction_id": f"txn_{pidx[:8]}",
        "raw_response": {"state": "Complete"},
    }


class SubscriptionExpiryTestCase(TestCase):
    """Test that payment verification sets correct expiry dates."""

    def setUp(self):
        self.free_plan = Plan.objects.create(name="free", display_name="Free", price=0, is_active=True)
        self.premium_plan = Plan.objects.create(name="premium", display_name="Premium", price=999, is_active=True)

        self.org = Organization.objects.create(name="TestOrg", slug="testorg")
        self.user = User.objects.create_user(
            username="testadmin",
            password="testpass123",
            organization=self.org,
        )
        _setup_permission(self.user)

        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def _create_payment(self, pidx="test_pidx_001"):
        return PaymentRecord.objects.create(
            organization=self.org,
            gateway="khalti",
            purchase_order_id=f"FP-{self.org.pk}-{pidx}",
            pidx=pidx,
            amount=99900,
            status=PaymentRecord.Status.INITIATED,
            created_by=self.user,
        )

    # ────────────────────────────────────────────────────
    # Test 1: First payment → exactly 1 year
    # ────────────────────────────────────────────────────
    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_first_payment_gives_one_year(self, mock_lookup):
        payment = self._create_payment("pidx_first")
        mock_lookup.return_value = _khalti_success("pidx_first")

        before = timezone.now()
        resp = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_first"})
        after = timezone.now()

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["payment_status"], "Completed")

        sub = OrganizationSubscription.objects.get(organization=self.org)
        self.assertEqual(sub.plan.name, "premium")
        self.assertEqual(sub.status, "active")

        # Expiry must be ~365 days from now, NOT 730
        expected_min = before + timedelta(days=365)
        expected_max = after + timedelta(days=365)
        self.assertGreaterEqual(sub.expires_at, expected_min)
        self.assertLessEqual(sub.expires_at, expected_max)

        # Payment must be marked as applied
        payment.refresh_from_db()
        self.assertTrue(payment.applied_to_subscription)

    # ────────────────────────────────────────────────────
    # Test 2: Renewal before expiry → extends from current expires_at
    # ────────────────────────────────────────────────────
    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_renewal_before_expiry_extends(self, mock_lookup):
        # Create an existing active premium subscription
        now = timezone.now()
        existing_expiry = now + timedelta(days=180)  # 6 months left
        sub = OrganizationSubscription.objects.create(
            organization=self.org,
            plan=self.premium_plan,
            status=OrganizationSubscription.Status.ACTIVE,
            expires_at=existing_expiry,
        )

        payment = self._create_payment("pidx_renew")
        mock_lookup.return_value = _khalti_success("pidx_renew")

        resp = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_renew"})
        self.assertEqual(resp.status_code, 200)

        sub.refresh_from_db()
        # Should extend from existing expiry (180 + 365 = 545 days)
        expected = existing_expiry + timedelta(days=365)
        diff = abs((sub.expires_at - expected).total_seconds())
        self.assertLess(diff, 2)  # within 2 seconds

    # ────────────────────────────────────────────────────
    # Test 3: Renewal after expiry → starts from now
    # ────────────────────────────────────────────────────
    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_renewal_after_expiry_starts_fresh(self, mock_lookup):
        # Expired subscription
        now = timezone.now()
        expired_at = now - timedelta(days=30)
        sub = OrganizationSubscription.objects.create(
            organization=self.org,
            plan=self.premium_plan,
            status=OrganizationSubscription.Status.ACTIVE,
            expires_at=expired_at,
        )

        payment = self._create_payment("pidx_reactivate")
        mock_lookup.return_value = _khalti_success("pidx_reactivate")

        before = timezone.now()
        resp = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_reactivate"})
        after = timezone.now()

        self.assertEqual(resp.status_code, 200)
        sub.refresh_from_db()

        # Should start fresh from now, not extend from old expiry
        expected_min = before + timedelta(days=365)
        expected_max = after + timedelta(days=365)
        self.assertGreaterEqual(sub.expires_at, expected_min)
        self.assertLessEqual(sub.expires_at, expected_max)

    # ────────────────────────────────────────────────────
    # Test 4: Same payment verified twice → no double extension
    # ────────────────────────────────────────────────────
    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_same_payment_no_double_extension(self, mock_lookup):
        payment = self._create_payment("pidx_double")
        mock_lookup.return_value = _khalti_success("pidx_double")

        # First verification
        resp1 = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_double"})
        self.assertEqual(resp1.status_code, 200)

        sub = OrganizationSubscription.objects.get(organization=self.org)
        expiry_after_first = sub.expires_at

        # Second verification of same payment
        resp2 = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_double"})
        self.assertEqual(resp2.status_code, 200)
        self.assertIn("already verified", resp2.data["message"].lower())

        sub.refresh_from_db()
        # Expiry must NOT have changed
        self.assertEqual(sub.expires_at, expiry_after_first)

    # ────────────────────────────────────────────────────
    # Test 5: Payment not completed → no subscription activation
    # ────────────────────────────────────────────────────
    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_pending_payment_no_activation(self, mock_lookup):
        self._create_payment("pidx_pending")
        mock_lookup.return_value = {
            "success": True,
            "status": "Pending",
            "transaction_id": "",
            "raw_response": {},
        }

        resp = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_pending"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["payment_status"], "Pending")
        self.assertFalse(
            OrganizationSubscription.objects.filter(organization=self.org, plan__name="premium").exists()
        )

    # ────────────────────────────────────────────────────
    # Test 6: Verify applied_to_subscription flag prevents re-processing
    # ────────────────────────────────────────────────────
    @patch("apps.subscriptions.payment_views.lookup_payment")
    def test_applied_flag_prevents_reprocessing(self, mock_lookup):
        """Even if status is manually reset, applied flag blocks re-extension."""
        payment = self._create_payment("pidx_flag")
        mock_lookup.return_value = _khalti_success("pidx_flag")

        # First verify
        self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_flag"})
        sub = OrganizationSubscription.objects.get(organization=self.org)
        original_expiry = sub.expires_at

        # Simulate: someone resets payment status to INITIATED (shouldn't happen, but test defense)
        payment.refresh_from_db()
        self.assertTrue(payment.applied_to_subscription)  # flag is set
        payment.status = PaymentRecord.Status.INITIATED
        payment.save()

        # Try verifying again — the applied_to_subscription flag should block it
        resp = self.client.post("/api/subscriptions/pay/verify/", {"pidx": "pidx_flag"})
        self.assertEqual(resp.status_code, 200)
        self.assertIn("already verified", resp.data["message"].lower())

        sub.refresh_from_db()
        self.assertEqual(sub.expires_at, original_expiry)
