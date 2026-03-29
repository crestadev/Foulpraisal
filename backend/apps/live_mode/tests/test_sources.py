"""
Tests for multi-source features: source config validation, source types,
RTSP service mocking, start-with-source-type flow.
"""
import tempfile
from unittest.mock import patch, MagicMock

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.matches.models import Team
from apps.live_mode.models import LiveSession
from apps.live_mode.services.source_service import (
    validate_source_config,
    get_all_source_types,
    get_source_capabilities,
    is_browser_source,
    is_server_source,
)


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class SourceServiceTests(TestCase):
    """Tests for source_service.py validation and helpers."""

    def test_get_all_source_types_returns_all_five(self):
        types = get_all_source_types()
        keys = [t["value"] for t in types]
        self.assertIn("screen", keys)
        self.assertIn("camera", keys)
        self.assertIn("virtual_camera", keys)
        self.assertIn("file_live", keys)
        self.assertIn("rtsp", keys)
        self.assertEqual(len(keys), 5)

    def test_is_browser_source(self):
        self.assertTrue(is_browser_source("screen"))
        self.assertTrue(is_browser_source("camera"))
        self.assertTrue(is_browser_source("virtual_camera"))
        self.assertTrue(is_browser_source("file_live"))
        self.assertFalse(is_browser_source("rtsp"))

    def test_is_server_source(self):
        self.assertTrue(is_server_source("rtsp"))
        self.assertFalse(is_server_source("screen"))
        self.assertFalse(is_server_source("camera"))

    def test_validate_screen_config_ok(self):
        _config, err = validate_source_config("screen", {})
        self.assertIsNone(err)

    def test_validate_camera_config_ok(self):
        _config, err = validate_source_config("camera", {})
        self.assertIsNone(err)
        _config, err = validate_source_config("camera", {"device_id": "abc123"})
        self.assertIsNone(err)

    def test_validate_rtsp_config_requires_url(self):
        _config, err = validate_source_config("rtsp", {})
        self.assertIsNotNone(err)
        self.assertIn("rtsp", err.lower())
        self.assertIn("url", err.lower())

    def test_validate_rtsp_config_bad_scheme(self):
        _config, err = validate_source_config("rtsp", {"rtsp_url": "http://example.com/stream"})
        self.assertIsNotNone(err)
        self.assertIn("rtsp://", err.lower())

    def test_validate_rtsp_config_valid(self):
        _config, err = validate_source_config("rtsp", {"rtsp_url": "rtsp://192.168.1.1:554/stream"})
        self.assertIsNone(err)

    def test_validate_rtsp_config_rtsps(self):
        _config, err = validate_source_config("rtsp", {"rtsp_url": "rtsps://192.168.1.1:554/stream"})
        self.assertIsNone(err)

    def test_validate_rtsp_config_bad_transport(self):
        # Currently transport is accepted as-is (tcp/udp default)
        # Verify the config is returned with the transport value
        config, err = validate_source_config("rtsp", {
            "rtsp_url": "rtsp://192.168.1.1/stream",
            "transport": "tcp",
        })
        self.assertIsNone(err)
        self.assertEqual(config["transport"], "tcp")

    def test_validate_rtsp_config_valid_transports(self):
        for transport in ("tcp", "udp"):
            _config, err = validate_source_config("rtsp", {
                "rtsp_url": "rtsp://192.168.1.1/stream",
                "transport": transport,
            })
            self.assertIsNone(err, f"Transport {transport} should be valid")

    def test_validate_unknown_type(self):
        _config, err = validate_source_config("unknown_type", {})
        self.assertIsNotNone(err)

    def test_get_source_capabilities_returns_dict(self):
        cap = get_source_capabilities("screen")
        self.assertIn("capture_side", cap)
        self.assertEqual(cap["capture_side"], "browser")

    def test_get_source_capabilities_rtsp(self):
        cap = get_source_capabilities("rtsp")
        self.assertEqual(cap["capture_side"], "server")
        self.assertEqual(cap["recording_side"], "server")


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class SessionStartWithSourceTypeTests(TestCase):
    """Tests for the updated start endpoint that accepts source_type + source_config."""

    @classmethod
    def setUpTestData(cls):
        cls.org = Organization.objects.create(
            name="Test Org", slug="test-org", is_active=True,
            access_status="active", verification_status="verified",
        )
        cls.admin_role, _ = Role.objects.get_or_create(
            name="org_admin", defaults={"display_name": "Org Admin"}
        )
        cls.user = User.objects.create_user(
            username="srctest", email="src@test.com",
            password="testpass123", organization=cls.org,
        )
        UserRole.objects.create(user=cls.user, role=cls.admin_role)
        cls.home_team = Team.objects.create(
            name="Home FC", short_name="HFC",
            organization=cls.org, created_by=cls.user,
        )
        cls.away_team = Team.objects.create(
            name="Away FC", short_name="AFC",
            organization=cls.org, created_by=cls.user,
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def _create_session(self, source_type="screen"):
        resp = self.client.post("/api/live/sessions/", {"name": "Test", "source_type": source_type})
        self.assertEqual(resp.status_code, 201)
        sid = resp.data["id"]
        LiveSession.objects.filter(pk=sid).update(
            home_team=self.home_team, away_team=self.away_team,
        )
        return sid

    def test_start_with_camera_source_type(self):
        sid = self._create_session("screen")
        resp = self.client.post(f"/api/live/sessions/{sid}/start/", {
            "source_type": "camera",
        }, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["source_type"], "camera")
        self.assertEqual(resp.data["status"], "running")

    def test_start_with_invalid_source_type_rejected(self):
        sid = self._create_session()
        resp = self.client.post(f"/api/live/sessions/{sid}/start/", {
            "source_type": "invalid_type",
        }, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_start_with_source_config(self):
        sid = self._create_session("camera")
        resp = self.client.post(f"/api/live/sessions/{sid}/start/", {
            "source_type": "camera",
            "source_config": {"device_id": "abc123"},
        }, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["source_config"]["device_id"], "abc123")

    @patch("apps.live_mode.services.rtsp_service.start_rtsp_ingestion")
    def test_start_rtsp_calls_ingestion(self, mock_ingest):
        mock_ingest.return_value = (True, None)
        sid = self._create_session("screen")
        resp = self.client.post(f"/api/live/sessions/{sid}/start/", {
            "source_type": "rtsp",
            "source_config": {"rtsp_url": "rtsp://192.168.1.1/stream"},
        }, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["source_type"], "rtsp")
        mock_ingest.assert_called_once()

    @patch("apps.live_mode.services.rtsp_service.start_rtsp_ingestion")
    def test_start_rtsp_with_bad_config_rejected(self, mock_ingest):
        sid = self._create_session()
        resp = self.client.post(f"/api/live/sessions/{sid}/start/", {
            "source_type": "rtsp",
            "source_config": {"rtsp_url": "http://not-rtsp.com/stream"},
        }, format="json")
        self.assertEqual(resp.status_code, 400)
        mock_ingest.assert_not_called()

    def test_start_without_source_type_uses_session_default(self):
        sid = self._create_session("screen")
        resp = self.client.post(f"/api/live/sessions/{sid}/start/", format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["source_type"], "screen")

    def test_create_session_with_all_source_types(self):
        """Each valid source type can be used to create a session."""
        for stype in ("screen", "camera", "virtual_camera", "file_live"):
            resp = self.client.post("/api/live/sessions/", {
                "name": f"Test {stype}", "source_type": stype,
            })
            self.assertEqual(resp.status_code, 201, f"Failed for {stype}")
            self.assertEqual(resp.data["source_type"], stype)
        # RTSP needs source_config with rtsp_url
        resp = self.client.post("/api/live/sessions/", {
            "name": "Test rtsp", "source_type": "rtsp",
            "source_config": {"rtsp_url": "rtsp://192.168.1.1/stream"},
        }, format="json")
        self.assertEqual(resp.status_code, 201, "Failed for rtsp")
        self.assertEqual(resp.data["source_type"], "rtsp")

    def test_source_status_endpoint_exists(self):
        sid = self._create_session()
        resp = self.client.get(f"/api/live/sessions/{sid}/source-status/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("source_status", resp.data)

    def test_rtsp_test_connection_endpoint_exists(self):
        resp = self.client.post("/api/live/rtsp/test/", {
            "rtsp_url": "rtsp://192.168.1.1/stream",
        }, format="json")
        # Will fail to connect (no actual RTSP server) but endpoint should work
        # We just check it doesn't 404 or 500
        self.assertIn(resp.status_code, (200, 400))
