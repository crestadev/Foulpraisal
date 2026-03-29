"""
Tests for pre-live team setup — session team assignment & gating.
"""
import tempfile

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.matches.models import Team
from apps.live_mode.models import LiveSession


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class TeamSetupTestBase(TestCase):
    """Shared setup for team-setup tests."""

    @classmethod
    def setUpTestData(cls):
        cls.org = Organization.objects.create(
            name="Test Org", slug="test-org-ts",
            is_active=True, access_status="active",
            verification_status="verified",
        )
        cls.admin_role, _ = Role.objects.get_or_create(
            name="org_admin", defaults={"display_name": "Org Admin"},
        )
        cls.admin_user = User.objects.create_user(
            username="ts_admin", email="tsadmin@test.com",
            password="pass123", organization=cls.org,
        )
        UserRole.objects.create(user=cls.admin_user, role=cls.admin_role)

        cls.other_org = Organization.objects.create(
            name="Other Org", slug="other-org-ts",
            is_active=True, access_status="active",
            verification_status="verified",
        )
        cls.other_admin = User.objects.create_user(
            username="ts_other", email="tsother@test.com",
            password="pass123", organization=cls.other_org,
        )
        UserRole.objects.create(user=cls.other_admin, role=cls.admin_role)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin_user)

    def _create_session(self, name="Test Match"):
        return LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            name=name,
            status=LiveSession.Status.CREATED,
        )

    def _create_team(self, name="FC Test", short_name="FCT", org=None):
        return Team.objects.create(
            name=name, short_name=short_name,
            organization=org or self.org,
            created_by=self.admin_user,
        )


# ── Team Setup Endpoint ─────────────────────────────────────────────────


class TeamSetupEndpointTests(TeamSetupTestBase):
    """POST /api/live/sessions/{id}/team-setup/"""

    def test_setup_with_existing_teams(self):
        session = self._create_session()
        home = self._create_team("Nepal FC", "NFC")
        away = self._create_team("Kathmandu FC", "KFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": home.pk, "away_team_id": away.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["home_team"], home.pk)
        self.assertEqual(resp.data["away_team"], away.pk)
        self.assertEqual(resp.data["home_team_detail"]["name"], "Nepal FC")
        self.assertEqual(resp.data["away_team_detail"]["short_name"], "KFC")

    def test_setup_with_inline_team_creation(self):
        session = self._create_session()

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {
                "home_team_new": {"name": "New Home FC", "short_name": "NH"},
                "away_team_new": {"name": "New Away FC", "short_name": "NA"},
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertIsNotNone(resp.data["home_team"])
        self.assertIsNotNone(resp.data["away_team"])
        # Teams should exist in DB
        self.assertTrue(Team.objects.filter(name="New Home FC").exists())
        self.assertTrue(Team.objects.filter(name="New Away FC").exists())
        # short_name should be uppercased
        self.assertEqual(
            Team.objects.get(name="New Home FC").short_name, "NH",
        )

    def test_setup_mixed_existing_and_new(self):
        session = self._create_session()
        existing = self._create_team("Existing FC", "EFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {
                "home_team_id": existing.pk,
                "away_team_new": {"name": "Brand New", "short_name": "BN"},
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["home_team"], existing.pk)
        self.assertTrue(Team.objects.filter(name="Brand New").exists())

    def test_auto_generates_session_name(self):
        session = self._create_session(name="")
        home = self._create_team("Team Alpha", "TA")
        away = self._create_team("Team Beta", "TB")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": home.pk, "away_team_id": away.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["name"], "Team Alpha vs Team Beta")

    def test_does_not_overwrite_existing_name(self):
        session = self._create_session(name="Custom Name")
        home = self._create_team("Team A", "TA")
        away = self._create_team("Team B", "TB")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": home.pk, "away_team_id": away.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["name"], "Custom Name")


class TeamSetupValidationTests(TeamSetupTestBase):
    """Validation rules for team setup."""

    def test_rejects_missing_home_team(self):
        session = self._create_session()
        away = self._create_team("Away FC", "AFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"away_team_id": away.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_rejects_missing_away_team(self):
        session = self._create_session()
        home = self._create_team("Home FC", "HFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": home.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_rejects_same_team_for_both(self):
        session = self._create_session()
        team = self._create_team("Only FC", "OFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": team.pk, "away_team_id": team.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("different", resp.data["detail"])

    def test_rejects_team_from_other_org(self):
        session = self._create_session()
        home = self._create_team("Home FC", "HFC")
        foreign_team = self._create_team("Foreign FC", "FFC", org=self.other_org)

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": home.pk, "away_team_id": foreign_team.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 404)

    def test_rejects_short_name_too_short(self):
        session = self._create_session()

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {
                "home_team_new": {"name": "Bad Name", "short_name": "X"},
                "away_team_new": {"name": "Good Name", "short_name": "GN"},
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_rejects_short_name_too_long(self):
        session = self._create_session()

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {
                "home_team_new": {"name": "Bad Name", "short_name": "TOOLONG"},
                "away_team_new": {"name": "Good Name", "short_name": "GN"},
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_rejects_short_name_non_alpha(self):
        session = self._create_session()

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {
                "home_team_new": {"name": "Bad Name", "short_name": "F1"},
                "away_team_new": {"name": "Good Name", "short_name": "GN"},
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_rejects_both_id_and_new_for_same_side(self):
        session = self._create_session()
        team = self._create_team("Some FC", "SFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {
                "home_team_id": team.pk,
                "home_team_new": {"name": "Another", "short_name": "AN"},
                "away_team_id": team.pk,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_rejects_setup_after_session_started(self):
        session = self._create_session()
        session.status = LiveSession.Status.RUNNING
        session.save(update_fields=["status"])

        home = self._create_team("Home FC", "HFC")
        away = self._create_team("Away FC", "AFC")

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/team-setup/",
            {"home_team_id": home.pk, "away_team_id": away.pk},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("before", resp.data["detail"])


class SessionStartGatingTests(TeamSetupTestBase):
    """Session start must be blocked until teams are set."""

    def test_start_blocked_without_teams(self):
        session = self._create_session()

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/start/",
            {"source_type": "screen"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("teams", resp.data["detail"].lower())

    def test_start_allowed_with_teams(self):
        session = self._create_session()
        home = self._create_team("Home FC", "HFC")
        away = self._create_team("Away FC", "AFC")
        session.home_team = home
        session.away_team = away
        session.save(update_fields=["home_team", "away_team"])

        resp = self.client.post(
            f"/api/live/sessions/{session.pk}/start/",
            {"source_type": "screen"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "running")


class SessionSerializerTeamTests(TeamSetupTestBase):
    """Session detail includes team data."""

    def test_session_detail_includes_team_data(self):
        session = self._create_session()
        home = self._create_team("Home FC", "HFC")
        away = self._create_team("Away FC", "AFC")
        session.home_team = home
        session.away_team = away
        session.save(update_fields=["home_team", "away_team"])

        resp = self.client.get(f"/api/live/sessions/{session.pk}/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["home_team_detail"]["name"], "Home FC")
        self.assertEqual(resp.data["away_team_detail"]["name"], "Away FC")
        self.assertEqual(resp.data["home_team_detail"]["short_name"], "HFC")

    def test_session_detail_no_teams(self):
        session = self._create_session()

        resp = self.client.get(f"/api/live/sessions/{session.pk}/")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.data["home_team_detail"])
        self.assertIsNone(resp.data["away_team_detail"])

    def test_session_list_includes_team_data(self):
        session = self._create_session()
        home = self._create_team("Home FC", "HFC")
        away = self._create_team("Away FC", "AFC")
        session.home_team = home
        session.away_team = away
        session.save(update_fields=["home_team", "away_team"])

        resp = self.client.get("/api/live/sessions/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)
        self.assertEqual(resp.data[0]["home_team_detail"]["name"], "Home FC")
