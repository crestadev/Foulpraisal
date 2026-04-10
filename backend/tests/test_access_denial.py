"""
Access Denial Tests — verifies that unauthorized user roles get 403 Forbidden
when hitting endpoints they should not have access to.

Tests cover the matches API endpoints against all 6 roles + cross-org isolation.
"""
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.roles_permissions.role_constants import (
    SYSTEM_OWNER, ORG_ADMIN, COMPETITION_MANAGER,
    TEAM_MANAGER, REFEREE, ANALYST, ALL_ROLES,
)
from apps.matches.models import Match, Team


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class AccessDenialTestBase(TestCase):
    """Shared fixtures for HTTP-level access denial tests."""

    @classmethod
    def setUpTestData(cls):
        # ── Organization ──
        cls.org = Organization.objects.create(
            name="Test FC", slug="test-fc",
            is_active=True, access_status="active",
            verification_status="verified",
        )
        cls.other_org = Organization.objects.create(
            name="Other FC", slug="other-fc",
            is_active=True, access_status="active",
            verification_status="verified",
        )

        # ── Roles ──
        cls.roles = {}
        for role_name in ALL_ROLES:
            cls.roles[role_name], _ = Role.objects.get_or_create(
                name=role_name,
                defaults={"display_name": role_name.replace("_", " ").title()},
            )

        # ── Users (one per role) ──
        cls.sys_owner = cls._make_user("sysowner", cls.org, is_system_owner=True)
        cls.admin = cls._make_user("admin", cls.org, role=ORG_ADMIN)
        cls.comp_mgr = cls._make_user("compmgr", cls.org, role=COMPETITION_MANAGER)
        cls.team_mgr = cls._make_user("teammgr", cls.org, role=TEAM_MANAGER)
        cls.referee = cls._make_user("referee", cls.org, role=REFEREE)
        cls.analyst = cls._make_user("analyst", cls.org, role=ANALYST)

        # Cross-org user (same role as admin, but different org)
        cls.cross_org_admin = cls._make_user("crossadmin", cls.other_org, role=ORG_ADMIN)

        # ── Match owned by admin ──
        cls.team_a = Team.objects.create(name="Team A", organization=cls.org, created_by=cls.admin)
        cls.match = Match.objects.create(
            title="Test Match",
            organization=cls.org,
            uploaded_by=cls.admin,
            status="uploaded",
            visibility="org_only",
        )

    @classmethod
    def _make_user(cls, name, org, role=None, is_system_owner=False):
        user = User.objects.create_user(
            username=name, email=f"{name}@test.com", password="pass1234",
            organization=org, is_system_owner=is_system_owner,
        )
        if role:
            UserRole.objects.create(user=user, role=cls.roles[role])
        return user

    def _client_for(self, user):
        """Return an authenticated APIClient for the given user."""
        client = APIClient()
        client.force_authenticate(user=user)
        return client


# ═══════════════════════════════════════════════════════════════════════
# 1. Match Create — only admin, sys_owner, CM, analyst allowed
# ═══════════════════════════════════════════════════════════════════════

class MatchManualCreateDenialTests(AccessDenialTestBase):
    """POST /api/matches/manual-create/ — team_manager and referee should be denied."""

    url = "/api/matches/manual-create/"

    def test_team_manager_cannot_create_match(self):
        resp = self._client_for(self.team_mgr).post(self.url, {"title": "New Match"})
        self.assertEqual(resp.status_code, 403)

    def test_referee_cannot_create_match(self):
        resp = self._client_for(self.referee).post(self.url, {"title": "New Match"})
        self.assertEqual(resp.status_code, 403)

    def test_admin_can_create_match(self):
        resp = self._client_for(self.admin).post(self.url, {"title": "New Match"})
        self.assertIn(resp.status_code, [200, 201])

    def test_cross_org_user_cannot_see_match(self):
        """Cross-org admin should not see matches from another org."""
        resp = self._client_for(self.cross_org_admin).get(f"/api/matches/{self.match.pk}/")
        self.assertIn(resp.status_code, [403, 404])


# ═══════════════════════════════════════════════════════════════════════
# 2. Match Update — team_manager and referee lack matches.update
# ═══════════════════════════════════════════════════════════════════════

class MatchUpdateDenialTests(AccessDenialTestBase):

    def test_team_manager_cannot_update_match(self):
        url = f"/api/matches/{self.match.pk}/update/"
        resp = self._client_for(self.team_mgr).patch(url, {"title": "Hacked"})
        self.assertEqual(resp.status_code, 403)

    def test_referee_cannot_update_match(self):
        url = f"/api/matches/{self.match.pk}/update/"
        resp = self._client_for(self.referee).patch(url, {"title": "Hacked"})
        self.assertEqual(resp.status_code, 403)

    def test_analyst_cannot_update_match(self):
        """Analyst lacks matches.update permission."""
        url = f"/api/matches/{self.match.pk}/update/"
        resp = self._client_for(self.analyst).patch(url, {"title": "Hacked"})
        self.assertEqual(resp.status_code, 403)

    def test_cross_org_admin_cannot_update_match(self):
        url = f"/api/matches/{self.match.pk}/update/"
        resp = self._client_for(self.cross_org_admin).patch(url, {"title": "Hacked"})
        self.assertIn(resp.status_code, [403, 404])


# ═══════════════════════════════════════════════════════════════════════
# 3. Match Delete — only admin, sys_owner, CM, analyst allowed
# ═══════════════════════════════════════════════════════════════════════

class MatchDeleteDenialTests(AccessDenialTestBase):

    def test_team_manager_cannot_delete_match(self):
        url = f"/api/matches/{self.match.pk}/delete/"
        resp = self._client_for(self.team_mgr).delete(url)
        self.assertEqual(resp.status_code, 403)

    def test_referee_cannot_delete_match(self):
        url = f"/api/matches/{self.match.pk}/delete/"
        resp = self._client_for(self.referee).delete(url)
        self.assertEqual(resp.status_code, 403)

    def test_cross_org_admin_cannot_delete_match(self):
        url = f"/api/matches/{self.match.pk}/delete/"
        resp = self._client_for(self.cross_org_admin).delete(url)
        self.assertIn(resp.status_code, [403, 404])


# ═══════════════════════════════════════════════════════════════════════
# 4. Match Publish — only admin and sys_owner
# ═══════════════════════════════════════════════════════════════════════

class MatchPublishDenialTests(AccessDenialTestBase):
    """PATCH /api/matches/<pk>/publish/ — only admin/sys_owner can publish.
    Roles whose queryset hides the match get 404 (also valid denial)."""

    def test_team_manager_cannot_publish(self):
        url = f"/api/matches/{self.match.pk}/publish/"
        resp = self._client_for(self.team_mgr).patch(url, {"visibility": "public"})
        self.assertIn(resp.status_code, [403, 404])

    def test_referee_cannot_publish(self):
        url = f"/api/matches/{self.match.pk}/publish/"
        resp = self._client_for(self.referee).patch(url, {"visibility": "public"})
        self.assertIn(resp.status_code, [403, 404])

    def test_analyst_cannot_publish(self):
        url = f"/api/matches/{self.match.pk}/publish/"
        resp = self._client_for(self.analyst).patch(url, {"visibility": "public"})
        self.assertIn(resp.status_code, [403, 404])

    def test_competition_manager_cannot_publish_public(self):
        """CM can see the match but cannot set visibility to public."""
        # CM only sees fixtures they created — create one for them
        cm_match = Match.objects.create(
            title="CM Match", organization=self.org,
            uploaded_by=self.comp_mgr, status="uploaded", visibility="org_only",
        )
        url = f"/api/matches/{cm_match.pk}/publish/"
        resp = self._client_for(self.comp_mgr).patch(url, {"visibility": "public"})
        self.assertEqual(resp.status_code, 403)


# ═══════════════════════════════════════════════════════════════════════
# 5. Match Archive — only admin and sys_owner
# ═══════════════════════════════════════════════════════════════════════

class MatchArchiveDenialTests(AccessDenialTestBase):
    """POST /api/matches/<pk>/archive/ — only admin/sys_owner can archive.
    Roles whose queryset hides the match get 404 (also valid denial)."""

    def test_team_manager_cannot_archive(self):
        url = f"/api/matches/{self.match.pk}/archive/"
        resp = self._client_for(self.team_mgr).post(url)
        self.assertIn(resp.status_code, [403, 404])

    def test_referee_cannot_archive(self):
        url = f"/api/matches/{self.match.pk}/archive/"
        resp = self._client_for(self.referee).post(url)
        self.assertIn(resp.status_code, [403, 404])

    def test_analyst_cannot_archive(self):
        url = f"/api/matches/{self.match.pk}/archive/"
        resp = self._client_for(self.analyst).post(url)
        self.assertIn(resp.status_code, [403, 404])

    def test_competition_manager_cannot_archive(self):
        url = f"/api/matches/{self.match.pk}/archive/"
        resp = self._client_for(self.comp_mgr).post(url)
        self.assertIn(resp.status_code, [403, 404])


# ═══════════════════════════════════════════════════════════════════════
# 6. Dashboard — team_manager, referee, analyst should still see it
#    (they have dashboard.view), but unauthenticated should not.
# ═══════════════════════════════════════════════════════════════════════

class DashboardDenialTests(AccessDenialTestBase):

    url = "/api/matches/dashboard/summary/"

    def test_unauthenticated_user_denied(self):
        client = APIClient()
        resp = client.get(self.url)
        self.assertIn(resp.status_code, [401, 403])


# ═══════════════════════════════════════════════════════════════════════
# 7. Team Management — team_manager can only manage assigned teams
# ═══════════════════════════════════════════════════════════════════════

class TeamManagementDenialTests(AccessDenialTestBase):

    def test_referee_cannot_create_team(self):
        resp = self._client_for(self.referee).post("/api/matches/teams/", {"name": "Evil Team"})
        self.assertEqual(resp.status_code, 403)

    def test_cross_org_cannot_access_team(self):
        url = f"/api/matches/teams/{self.team_a.pk}/"
        resp = self._client_for(self.cross_org_admin).get(url)
        self.assertIn(resp.status_code, [403, 404])


# ═══════════════════════════════════════════════════════════════════════
# 8. Org Suspended — all users should be denied
# ═══════════════════════════════════════════════════════════════════════

class SuspendedOrgDenialTests(AccessDenialTestBase):

    def test_suspended_org_user_denied(self):
        """User from an org with access_status != 'active' should get 403."""
        suspended_org = Organization.objects.create(
            name="Suspended FC", slug="suspended-fc",
            is_active=True, access_status="pending",
        )
        user = self._make_user("suspended_user", suspended_org, role=ORG_ADMIN)
        resp = self._client_for(user).get("/api/matches/")
        self.assertEqual(resp.status_code, 403)


# ═══════════════════════════════════════════════════════════════════════
# 9. Invalid File Upload — non-video files should be rejected
# ═══════════════════════════════════════════════════════════════════════

class InvalidFileUploadTests(AccessDenialTestBase):
    """POST /api/matches/create/ — uploading non-video files should fail validation."""

    url = "/api/matches/create/"

    def test_pdf_upload_rejected(self):
        """A PDF file should be rejected with 400."""
        pdf = SimpleUploadedFile("report.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        resp = self._client_for(self.admin).post(self.url, {"title": "Bad Upload", "video": pdf}, format="multipart")
        self.assertEqual(resp.status_code, 400)

    def test_txt_upload_rejected(self):
        """A plain text file should be rejected."""
        txt = SimpleUploadedFile("notes.txt", b"Hello world", content_type="text/plain")
        resp = self._client_for(self.admin).post(self.url, {"title": "Bad Upload", "video": txt}, format="multipart")
        self.assertEqual(resp.status_code, 400)

    def test_exe_upload_rejected(self):
        """An executable should be rejected."""
        exe = SimpleUploadedFile("malware.exe", b"\x4d\x5a\x90\x00", content_type="application/x-msdownload")
        resp = self._client_for(self.admin).post(self.url, {"title": "Bad Upload", "video": exe}, format="multipart")
        self.assertEqual(resp.status_code, 400)

    def test_image_upload_rejected(self):
        """An image file should be rejected (not a video)."""
        img = SimpleUploadedFile("photo.jpg", b"\xff\xd8\xff\xe0", content_type="image/jpeg")
        resp = self._client_for(self.admin).post(self.url, {"title": "Bad Upload", "video": img}, format="multipart")
        self.assertEqual(resp.status_code, 400)

    def test_mp4_upload_accepted(self):
        """A valid .mp4 file should pass validation (may fail on other grounds but not 400 for file type)."""
        mp4 = SimpleUploadedFile("match.mp4", b"\x00\x00\x00\x1cftypisom", content_type="video/mp4")
        resp = self._client_for(self.admin).post(self.url, {"title": "Good Upload", "video": mp4}, format="multipart")
        self.assertIn(resp.status_code, [200, 201])
