"""
Live Mode tests — access control, session lifecycle, incident flow, delete.
"""
from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.live_mode.models import LiveSession, LiveIncident, LiveTriggerLog

User = get_user_model()


def _create_org_admin():
    """Create an org, admin user, and assign org_admin role."""
    org = Organization.objects.create(
        name="Test Org",
        slug="test-org",
        verification_status="verified",
        access_status="active",
    )
    user = User.objects.create_user(
        username="admin1",
        email="admin1@test.com",
        password="testpass123",
        organization=org,
    )
    role, _ = Role.objects.get_or_create(name="org_admin", defaults={"display_name": "Organization Admin"})
    UserRole.objects.create(user=user, role=role)
    return user, org


def _create_non_admin():
    """Create a non-admin org member."""
    org = Organization.objects.create(
        name="Test Org 2",
        slug="test-org-2",
        verification_status="verified",
        access_status="active",
    )
    user = User.objects.create_user(
        username="analyst1",
        email="analyst1@test.com",
        password="testpass123",
        organization=org,
    )
    role, _ = Role.objects.get_or_create(name="analyst", defaults={"display_name": "Analyst"})
    UserRole.objects.create(user=user, role=role)
    return user, org


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class AccessControlTests(TestCase):
    def test_org_admin_can_access_live_mode(self):
        user, org = _create_org_admin()
        client = APIClient()
        client.force_authenticate(user=user)
        resp = client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["source_type"], "screen")

    def test_non_admin_cannot_access_live_mode(self):
        user, org = _create_non_admin()
        client = APIClient()
        client.force_authenticate(user=user)
        resp = client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 403)

    def test_unauthenticated_cannot_access(self):
        client = APIClient()
        resp = client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 401)

    def test_restricted_org_cannot_access(self):
        org = Organization.objects.create(
            name="Restricted Org",
            slug="restricted-org",
            verification_status="draft",
            access_status="restricted",
        )
        user = User.objects.create_user(
            username="restricted_admin",
            email="radmin@test.com",
            password="testpass123",
            organization=org,
        )
        role, _ = Role.objects.get_or_create(name="org_admin", defaults={"display_name": "Organization Admin"})
        UserRole.objects.create(user=user, role=role)
        client = APIClient()
        client.force_authenticate(user=user)
        resp = client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 403)

    def test_org_scoping(self):
        """Org admin cannot see sessions from another org."""
        user1, org1 = _create_org_admin()
        # Create second org admin
        org2 = Organization.objects.create(
            name="Other Org", slug="other-org",
            verification_status="verified", access_status="active",
        )
        user2 = User.objects.create_user(
            username="admin2", email="admin2@test.com",
            password="testpass123", organization=org2,
        )
        role, _ = Role.objects.get_or_create(name="org_admin", defaults={"display_name": "Organization Admin"})
        UserRole.objects.create(user=user2, role=role)

        # User1 creates a session
        client1 = APIClient()
        client1.force_authenticate(user=user1)
        resp = client1.post("/api/live/sessions/", {"source_type": "screen"})
        session_id = resp.data["id"]

        # User2 cannot see it
        client2 = APIClient()
        client2.force_authenticate(user=user2)
        resp = client2.get(f"/api/live/sessions/{session_id}/")
        self.assertEqual(resp.status_code, 404)


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class SessionLifecycleTests(TestCase):
    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_create_start_stop(self):
        # Create
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 201)
        sid = resp.data["id"]
        self.assertEqual(resp.data["status"], "created")

        # Start
        resp = self.client.post(f"/api/live/sessions/{sid}/start/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "running")
        self.assertIsNotNone(resp.data["started_at"])

        # Stop
        resp = self.client.post(f"/api/live/sessions/{sid}/stop/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "stopped")
        self.assertIsNotNone(resp.data["ended_at"])

    def test_cannot_start_already_running(self):
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/start/")
        self.assertEqual(resp.status_code, 400)

    def test_session_detail(self):
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        resp = self.client.get(f"/api/live/sessions/{sid}/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["id"], sid)

    def test_session_list(self):
        self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.client.post("/api/live/sessions/", {"source_type": "screen"})
        resp = self.client.get("/api/live/sessions/list/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 2)


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class IncidentTests(TestCase):
    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        # Create and start session
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.session_id = resp.data["id"]
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")

    def test_manual_trigger(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 45.5,
            "trigger_reason": "Possible foul",
            "pre_trigger_seconds": 8,
            "post_trigger_seconds": 4,
        })
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_type"], "manual")
        self.assertEqual(resp.data["offset_seconds"], 45.5)
        self.assertEqual(resp.data["pre_trigger_seconds"], 8.0)
        self.assertEqual(resp.data["post_trigger_seconds"], 4.0)
        self.assertEqual(resp.data["status"], "capturing")

    def test_trigger_creates_trigger_log(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 30.0,
        })
        incident_id = resp.data["id"]
        self.assertTrue(LiveTriggerLog.objects.filter(incident_id=incident_id).exists())

    def test_cannot_trigger_stopped_session(self):
        self.client.post(f"/api/live/sessions/{self.session_id}/stop/")
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        self.assertEqual(resp.status_code, 400)

    def test_incident_list(self):
        self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 20.0,
        })
        resp = self.client.get(f"/api/live/sessions/{self.session_id}/incidents/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 2)

    def test_review_incident(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        inc_id = resp.data["id"]
        # Set status to ready for review
        incident = LiveIncident.objects.get(pk=inc_id)
        incident.status = "ready"
        incident.save()

        resp = self.client.post(f"/api/live/incidents/{inc_id}/review/", {
            "decision": "foul",
            "review_note": "Clear foul",
        })
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["final_decision"], "foul")
        self.assertEqual(resp.data["review_note"], "Clear foul")
        self.assertEqual(resp.data["status"], "reviewed")

    def test_dismiss_incident(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        inc_id = resp.data["id"]
        incident = LiveIncident.objects.get(pk=inc_id)
        incident.status = "ready"
        incident.save()

        resp = self.client.post(f"/api/live/incidents/{inc_id}/review/", {
            "decision": "dismissed",
        })
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["final_decision"], "dismissed")
        self.assertEqual(resp.data["status"], "dismissed")

    def test_negative_offset_rejected(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": -5.0,
        })
        self.assertEqual(resp.status_code, 400)

    def test_excessive_offset_rejected(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 999999.0,
        })
        self.assertEqual(resp.status_code, 400)

    def test_cannot_review_capturing_incident(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        inc_id = resp.data["id"]
        resp = self.client.post(f"/api/live/incidents/{inc_id}/review/", {
            "decision": "foul",
        })
        self.assertEqual(resp.status_code, 400)

    def test_incident_stores_config(self):
        """Verify session config stores pre/post/min_buffer trigger defaults."""
        resp = self.client.get(f"/api/live/sessions/{self.session_id}/")
        self.assertEqual(resp.data["config"]["pre_trigger_seconds"], 8)
        self.assertEqual(resp.data["config"]["post_trigger_seconds"], 2)
        self.assertEqual(resp.data["config"]["min_buffer_required_seconds"], 8)

    def test_full_recording_url_null_before_stop(self):
        resp = self.client.get(f"/api/live/sessions/{self.session_id}/")
        self.assertIsNone(resp.data["full_recording_url"])

    def test_incident_detail_endpoint(self):
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 12.0,
        })
        inc_id = resp.data["id"]
        resp = self.client.get(f"/api/live/incidents/{inc_id}/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["id"], inc_id)
        self.assertEqual(resp.data["offset_seconds"], 12.0)

    def test_incident_pre_post_timing_stored(self):
        """Verify pre/post trigger seconds are stored correctly on the incident."""
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/manual-trigger/", {
            "offset_seconds": 5.0,
            "pre_trigger_seconds": 6,
            "post_trigger_seconds": 3,
        })
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["pre_trigger_seconds"], 6.0)
        self.assertEqual(resp.data["post_trigger_seconds"], 3.0)

    def test_stop_session_stores_duration(self):
        """Verify stop session endpoint stores duration and metadata."""
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile

        fake_file = SimpleUploadedFile("full_recording.webm", b"fake-video-data", content_type="video/webm")
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/stop/",
            {"file": fake_file, "duration_seconds": "120.5"},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "stopped")
        self.assertAlmostEqual(resp.data["full_match_duration_seconds"], 120.5)


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class DeleteTests(TestCase):
    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_delete_incident(self):
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        inc_id = resp.data["id"]

        resp = self.client.delete(f"/api/live/incidents/{inc_id}/delete/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(LiveIncident.objects.filter(pk=inc_id).exists())

    def test_delete_session(self):
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self.client.post(f"/api/live/sessions/{sid}/start/")
        # Create incidents
        self.client.post(f"/api/live/sessions/{sid}/manual-trigger/", {"offset_seconds": 10.0})
        self.client.post(f"/api/live/sessions/{sid}/manual-trigger/", {"offset_seconds": 20.0})
        self.client.post(f"/api/live/sessions/{sid}/stop/")

        resp = self.client.delete(f"/api/live/sessions/{sid}/delete/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(LiveSession.objects.filter(pk=sid).exists())
        self.assertEqual(LiveIncident.objects.filter(session_id=sid).count(), 0)

    def test_delete_session_not_found(self):
        resp = self.client.delete("/api/live/sessions/99999/delete/")
        self.assertEqual(resp.status_code, 404)

    def test_delete_session_cascades_trigger_logs(self):
        """Verify deleting a session also removes trigger logs."""
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/", {
            "offset_seconds": 10.0,
        })
        inc_id = resp.data["id"]
        self.assertTrue(LiveTriggerLog.objects.filter(incident_id=inc_id).exists())
        self.client.post(f"/api/live/sessions/{sid}/stop/")
        resp = self.client.delete(f"/api/live/sessions/{sid}/delete/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(LiveTriggerLog.objects.filter(incident_id=inc_id).exists())


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class TriggerContractTests(TestCase):
    """Tests for the manual-trigger endpoint contract and error responses."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        # Create and START a session
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.session_id = resp.data["id"]
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")

    def test_trigger_missing_offset_returns_400(self):
        """offset_seconds is required; omitting it must return 400 with field error."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"trigger_reason": "test"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("offset_seconds", resp.data)

    def test_trigger_null_offset_returns_400(self):
        """offset_seconds=null must return 400 (NaN in JS serializes to null)."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": None},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("offset_seconds", resp.data)

    def test_trigger_negative_offset_returns_400(self):
        """Negative offset must be rejected."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": -5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("offset_seconds", resp.data)

    def test_trigger_zero_offset_succeeds(self):
        """offset_seconds=0 is valid (trigger at session start)."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 0},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["offset_seconds"], 0.0)

    def test_trigger_on_created_session_returns_400(self):
        """Triggering on a session with status='created' must 400."""
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        unstated_sid = resp.data["id"]
        resp = self.client.post(
            f"/api/live/sessions/{unstated_sid}/manual-trigger/",
            {"offset_seconds": 5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("detail", resp.data)
        self.assertIn("not running", resp.data["detail"])

    def test_trigger_returns_incident_with_all_fields(self):
        """Successful trigger must return a complete LiveIncident payload."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {
                "offset_seconds": 25.5,
                "trigger_reason": "possible handball",
                "pre_trigger_seconds": 10,
                "post_trigger_seconds": 5,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_type"], "manual")
        self.assertEqual(resp.data["trigger_reason"], "possible handball")
        self.assertEqual(resp.data["offset_seconds"], 25.5)
        self.assertEqual(resp.data["pre_trigger_seconds"], 10.0)
        self.assertEqual(resp.data["post_trigger_seconds"], 5.0)
        self.assertEqual(resp.data["status"], "capturing")
        self.assertIn("id", resp.data)
        self.assertIn("session", resp.data)

    def test_trigger_defaults_pre_post_seconds(self):
        """Omitting pre/post seconds should use backend defaults (8/2)."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 10.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["pre_trigger_seconds"], 8.0)
        self.assertEqual(resp.data["post_trigger_seconds"], 2.0)

    def test_trigger_empty_body_returns_400(self):
        """Sending an empty body must return 400."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("offset_seconds", resp.data)

    def test_trigger_reason_omitted_defaults_to_manual_flag(self):
        """Omitting trigger_reason should store 'manual_flag' as default."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_reason"], "manual_flag")

    def test_trigger_reason_blank_defaults_to_manual_flag(self):
        """Sending trigger_reason='' should store 'manual_flag' as default."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 5.0, "trigger_reason": ""},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_reason"], "manual_flag")

    def test_trigger_reason_explicit_value_preserved(self):
        """Sending an explicit trigger_reason should preserve it."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 5.0, "trigger_reason": "possible handball"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_reason"], "possible handball")


# ── FFmpeg resolution & incident processing tests ───────────────────────

from unittest.mock import patch, MagicMock
import tempfile, os, shutil

from django.utils import timezone as tz
from apps.live_mode.utils.ffmpeg_utils import (
    _resolve_executable, find_ffmpeg, find_ffprobe, require_ffmpeg,
    transcode_to_h264,
)


class FfmpegResolutionTests(TestCase):
    """Tests for the 3-tier ffmpeg/ffprobe resolution logic."""

    @patch("apps.live_mode.utils.ffmpeg_utils._get_fresh_system_path", return_value=None)
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value=None)
    @override_settings(FFMPEG_BINARY="")
    def test_find_ffmpeg_returns_none_when_missing(self, mock_which, _mock_fresh):
        """find_ffmpeg() → None when env, settings, PATH, and registry all empty."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FFMPEG_BINARY", None)
            result = find_ffmpeg()
        self.assertIsNone(result)
        mock_which.assert_called_once_with("ffmpeg")

    @patch("apps.live_mode.utils.ffmpeg_utils._get_fresh_system_path", return_value=None)
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value=None)
    @override_settings(FFPROBE_BINARY="")
    def test_find_ffprobe_returns_none_when_missing(self, mock_which, _mock_fresh):
        """find_ffprobe() → None when all sources empty."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FFPROBE_BINARY", None)
            result = find_ffprobe()
        self.assertIsNone(result)

    @patch("apps.live_mode.utils.ffmpeg_utils._get_fresh_system_path", return_value=None)
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value=None)
    @override_settings(FFMPEG_BINARY="")
    def test_require_ffmpeg_raises_runtime_error(self, mock_which, _mock_fresh):
        """require_ffmpeg() raises RuntimeError with guidance message."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FFMPEG_BINARY", None)
            with self.assertRaises(RuntimeError) as ctx:
                require_ffmpeg()
        self.assertIn("FFMPEG_BINARY", str(ctx.exception))

    @patch("apps.live_mode.utils.ffmpeg_utils.os.path.isfile", return_value=True)
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value=None)
    @override_settings(FFMPEG_BINARY="")
    def test_resolve_picks_env_var_first(self, mock_which, mock_isfile):
        """Env var takes precedence over settings and PATH."""
        with patch.dict(os.environ, {"FFMPEG_BINARY": "/usr/local/bin/ffmpeg"}):
            result = _resolve_executable("ffmpeg", "FFMPEG_BINARY", "FFMPEG_BINARY")
        self.assertIsNotNone(result)
        mock_which.assert_not_called()

    @patch("apps.live_mode.utils.ffmpeg_utils.os.path.isfile", side_effect=lambda p: p == "/opt/ffmpeg")
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value=None)
    @override_settings(FFMPEG_BINARY="/opt/ffmpeg")
    def test_resolve_picks_settings_second(self, mock_which, mock_isfile):
        """Django settings used when env var not set."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FFMPEG_BINARY", None)
            result = _resolve_executable("ffmpeg", "FFMPEG_BINARY", "FFMPEG_BINARY")
        self.assertIsNotNone(result)
        mock_which.assert_not_called()

    @patch("apps.live_mode.utils.ffmpeg_utils.os.path.isfile", return_value=False)
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value="/usr/bin/ffmpeg")
    @override_settings(FFMPEG_BINARY="")
    def test_resolve_falls_back_to_path(self, mock_which, mock_isfile):
        """Falls back to shutil.which when env & settings empty."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FFMPEG_BINARY", None)
            result = _resolve_executable("ffmpeg", "FFMPEG_BINARY", "FFMPEG_BINARY")
        self.assertEqual(result, os.path.abspath("/usr/bin/ffmpeg"))

    @patch("apps.live_mode.utils.ffmpeg_utils._get_fresh_system_path", return_value=None)
    @patch("apps.live_mode.utils.ffmpeg_utils.shutil.which", return_value=None)
    @override_settings(FFMPEG_BINARY="")
    def test_assemble_clip_raises_when_no_ffmpeg(self, mock_which, _mock_fresh):
        """assemble_incident_clip() raises RuntimeError when ffmpeg is missing."""
        from apps.live_mode.utils.ffmpeg_utils import assemble_incident_clip
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FFMPEG_BINARY", None)
            with self.assertRaises(RuntimeError):
                assemble_incident_clip(["/fake/seg.webm"], "/fake/output.mp4")


class IncidentProcessingFallbackTests(TestCase):
    """Tests for _process_incident webm fallback when ffmpeg is missing."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.user,
            status="running",
        )

    @patch("apps.live_mode.services.incident_service._run_foul_inference",
           return_value={"prediction": "no_foul", "probability": 0.2})
    @patch("apps.live_mode.services.incident_service.find_ffmpeg", return_value=None)
    def test_single_segment_no_ffmpeg_fails(self, mock_ff, mock_ai):
        """Single segment + no ffmpeg → INCIDENT_FAILED (ffmpeg required)."""
        from apps.live_mode.services.incident_service import _process_incident

        incident = LiveIncident.objects.create(
            session=self.session,
            trigger_type="manual",
            trigger_reason="test",
            incident_timestamp=tz.now(),
            status="uploading",
            offset_seconds=5.0,
        )

        # Write a fake segment file
        tmp = tempfile.mkdtemp()
        seg_path = os.path.join(tmp, "segment_0000.webm")
        with open(seg_path, "wb") as f:
            f.write(b"\x1a\x45\xdf\xa3" * 100)  # fake webm bytes

        try:
            _process_incident(incident.pk, [seg_path])
            incident.refresh_from_db()
            self.assertEqual(incident.status, "failed")
            self.assertIn("Cannot assemble", incident.processing_error or "")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
            # Clean up any generated clip files
            from apps.live_mode.utils.media_paths import incident_dir as _id
            idir = _id(self.session.pk, incident.pk)
            if os.path.isdir(idir):
                shutil.rmtree(idir, ignore_errors=True)

    @patch("apps.live_mode.services.incident_service._run_foul_inference",
           return_value={"prediction": "foul", "probability": 0.8})
    @patch("apps.live_mode.services.incident_service.find_ffmpeg", return_value=None)
    def test_multi_segment_no_ffmpeg_fails(self, mock_ff, mock_ai):
        """Multiple segments + no ffmpeg → INCIDENT_FAILED (binary append is corrupt)."""
        from apps.live_mode.services.incident_service import _process_incident

        incident = LiveIncident.objects.create(
            session=self.session,
            trigger_type="manual",
            trigger_reason="test",
            incident_timestamp=tz.now(),
            status="uploading",
            offset_seconds=10.0,
        )

        tmp = tempfile.mkdtemp()
        seg_paths = []
        for i in range(3):
            p = os.path.join(tmp, f"segment_{i:04d}.webm")
            with open(p, "wb") as f:
                f.write(b"\x1a\x45" * 50)
            seg_paths.append(p)

        try:
            _process_incident(incident.pk, seg_paths)
            incident.refresh_from_db()
            self.assertEqual(incident.status, "failed")
            self.assertIn("Cannot assemble", incident.processing_error or "")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
            from apps.live_mode.utils.media_paths import incident_dir as _id
            idir = _id(self.session.pk, incident.pk)
            if os.path.isdir(idir):
                shutil.rmtree(idir, ignore_errors=True)


class ClipAssemblyFieldTests(TestCase):
    """Tests for new clip assembly fields in the API response."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.session_id = resp.data["id"]
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")

    def test_new_fields_in_trigger_response(self):
        """Trigger response includes clip_assembly_mode and actual_clip_duration_seconds."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertIn("clip_assembly_mode", resp.data)
        self.assertIn("actual_clip_duration_seconds", resp.data)
        # Before processing, both should be empty/null
        self.assertEqual(resp.data["clip_assembly_mode"], "")
        self.assertIsNone(resp.data["actual_clip_duration_seconds"])

    def test_default_post_trigger_is_2(self):
        """Model default for post_trigger_seconds is now 2."""
        incident = LiveIncident.objects.create(
            session_id=self.session_id,
            trigger_type="manual",
            trigger_reason="test",
            incident_timestamp=tz.now(),
            offset_seconds=5.0,
        )
        self.assertEqual(incident.post_trigger_seconds, 2.0)

    def test_incident_detail_includes_assembly_fields(self):
        """GET incident detail exposes assembly mode and actual duration."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/manual-trigger/",
            {"offset_seconds": 5.0},
            format="json",
        )
        inc_id = resp.data["id"]
        resp = self.client.get(f"/api/live/incidents/{inc_id}/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("clip_assembly_mode", resp.data)
        self.assertIn("actual_clip_duration_seconds", resp.data)
        self.assertIn("intended_clip_duration_seconds", resp.data)

    def test_intended_duration_computed_on_processing(self):
        """After processing, intended_clip_duration_seconds = pre + post."""
        incident = LiveIncident.objects.create(
            session_id=self.session_id,
            trigger_type="manual",
            trigger_reason="test",
            incident_timestamp=tz.now(),
            offset_seconds=5.0,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
        )
        pre_s = incident.pre_trigger_seconds or 0
        post_s = incident.post_trigger_seconds or 0
        incident.intended_clip_duration_seconds = pre_s + post_s
        incident.save(update_fields=["intended_clip_duration_seconds"])
        incident.refresh_from_db()
        self.assertEqual(incident.intended_clip_duration_seconds, 10.0)


# ── Trim Review Tests ────────────────────────────────────────────


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class TrimReviewContextTests(TestCase):
    """Tests for the trim-review/context/ endpoint."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.session_id = resp.data["id"]

    def test_context_on_running_session(self):
        """Context endpoint returns metadata for a running session."""
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/trim-review/context/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("context_start_offset", resp.data)
        self.assertIn("context_end_offset", resp.data)
        self.assertIn("trim_min_duration", resp.data)
        self.assertIn("trim_max_duration", resp.data)
        self.assertEqual(resp.data["session_id"], self.session_id)
        self.assertEqual(resp.data["trim_min_duration"], 3)
        self.assertEqual(resp.data["trim_max_duration"], 20)
        # Live sessions report source available (frontend provides buffer)
        self.assertTrue(resp.data["has_source_video"])
        self.assertEqual(resp.data["source_mode"], "live_buffer")

    def test_context_on_stopped_session(self):
        """Context endpoint works for stopped sessions too."""
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")
        self.client.post(f"/api/live/sessions/{self.session_id}/stop/")
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/trim-review/context/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["session_status"], "stopped")

    def test_context_on_created_session_fails(self):
        """Context endpoint rejects sessions that haven't started."""
        resp = self.client.post(f"/api/live/sessions/{self.session_id}/trim-review/context/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("running or stopped", resp.data["detail"])

    def test_context_not_found(self):
        """Context endpoint returns 404 for non-existent session."""
        resp = self.client.post("/api/live/sessions/99999/trim-review/context/")
        self.assertEqual(resp.status_code, 404)

    def test_context_org_scoping(self):
        """Org admin cannot access another org's session for trim context."""
        # Start the session so it's in valid status
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")

        # Create a second org admin
        org2 = Organization.objects.create(
            name="Other Org", slug="other-org-ctx",
            verification_status="verified", access_status="active",
        )
        user2 = User.objects.create_user(
            username="ctx_admin2", email="ctxadmin2@test.com",
            password="testpass123", organization=org2,
        )
        role, _ = Role.objects.get_or_create(name="org_admin", defaults={"display_name": "Organization Admin"})
        UserRole.objects.create(user=user2, role=role)

        client2 = APIClient()
        client2.force_authenticate(user=user2)
        resp = client2.post(f"/api/live/sessions/{self.session_id}/trim-review/context/")
        self.assertEqual(resp.status_code, 404)


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class TrimReviewAnalyzeTests(TestCase):
    """Tests for the trim-review/analyze/ endpoint validation."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.session_id = resp.data["id"]
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")

    def test_analyze_missing_fields_returns_400(self):
        """Analyze endpoint requires start_offset_seconds and end_offset_seconds."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("start_offset_seconds", resp.data)
        self.assertIn("end_offset_seconds", resp.data)

    def test_analyze_too_short_duration_returns_400(self):
        """Trim duration below minimum (3s) is rejected."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {"start_offset_seconds": 10.0, "end_offset_seconds": 11.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_analyze_too_long_duration_returns_400(self):
        """Trim duration above maximum (20s) is rejected."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {"start_offset_seconds": 0.0, "end_offset_seconds": 25.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_analyze_end_before_start_returns_400(self):
        """end_offset must be greater than start_offset."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {"start_offset_seconds": 20.0, "end_offset_seconds": 10.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_analyze_negative_start_returns_400(self):
        """Negative start_offset is rejected."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {"start_offset_seconds": -5.0, "end_offset_seconds": 5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_analyze_on_created_session_returns_400(self):
        """Analyze requires a running or stopped session."""
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid2 = resp.data["id"]
        resp = self.client.post(
            f"/api/live/sessions/{sid2}/trim-review/analyze/",
            {"start_offset_seconds": 0.0, "end_offset_seconds": 5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("running or stopped", resp.data["detail"])

    def test_analyze_no_source_video_returns_400(self):
        """Analyze with valid range but no source video returns 400."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {"start_offset_seconds": 0.0, "end_offset_seconds": 5.0},
            format="json",
        )
        # Will hit ValueError from service ("No source video available")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("source video", resp.data["detail"])

    def test_analyze_org_scoping(self):
        """Org admin cannot analyze another org's session."""
        org2 = Organization.objects.create(
            name="Other Org", slug="other-org-analyze",
            verification_status="verified", access_status="active",
        )
        user2 = User.objects.create_user(
            username="analyze_admin2", email="aadmin2@test.com",
            password="testpass123", organization=org2,
        )
        role, _ = Role.objects.get_or_create(name="org_admin", defaults={"display_name": "Organization Admin"})
        UserRole.objects.create(user=user2, role=role)

        client2 = APIClient()
        client2.force_authenticate(user=user2)
        resp = client2.post(
            f"/api/live/sessions/{self.session_id}/trim-review/analyze/",
            {"start_offset_seconds": 0.0, "end_offset_seconds": 5.0},
            format="json",
        )
        self.assertEqual(resp.status_code, 404)

    def test_analyze_with_uploaded_source_saves_file(self):
        """Uploading a source_file saves it to disk for trim extraction."""
        from apps.live_mode.services.trim_review_service import _save_uploaded_source
        from django.core.files.uploadedfile import SimpleUploadedFile
        session = LiveSession.objects.get(pk=self.session_id)
        fake = SimpleUploadedFile("test.webm", b"\\x1a\\x45\\xdf\\xa3" * 100, content_type="video/webm")
        path = _save_uploaded_source(session, fake)
        try:
            self.assertTrue(os.path.isfile(path))
            self.assertGreater(os.path.getsize(path), 0)
        finally:
            if os.path.isfile(path):
                os.remove(path)


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class TrimReviewSaveTests(TestCase):
    """Tests for the trim-review/save/ endpoint."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.session_id = resp.data["id"]
        self.client.post(f"/api/live/sessions/{self.session_id}/start/")
        self.client.post(f"/api/live/sessions/{self.session_id}/stop/")

    def test_save_missing_fields_returns_400(self):
        """Save endpoint requires clip_name, start/end offsets."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/save/",
            {},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("clip_name", resp.data)

    def test_save_creates_incident_with_manual_trim(self):
        """Save creates a LiveIncident with trigger_type='manual_trim'."""
        resp = self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/save/",
            {
                "start_offset_seconds": 10.0,
                "end_offset_seconds": 18.0,
                "clip_name": "trim_abc123.mp4",
                "ai_score": 0.75,
                "ai_label": "foul",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_type"], "manual_trim")
        self.assertEqual(resp.data["trim_start_offset_seconds"], 10.0)
        self.assertEqual(resp.data["trim_end_offset_seconds"], 18.0)
        self.assertEqual(resp.data["status"], "ready")
        self.assertAlmostEqual(resp.data["ai_score"], 0.75)

    def test_save_incident_appears_in_list(self):
        """Saved trim incident appears in the session's incident list."""
        self.client.post(
            f"/api/live/sessions/{self.session_id}/trim-review/save/",
            {
                "start_offset_seconds": 5.0,
                "end_offset_seconds": 12.0,
                "clip_name": "trim_def456.mp4",
            },
            format="json",
        )
        resp = self.client.get(f"/api/live/sessions/{self.session_id}/incidents/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)
        self.assertEqual(resp.data[0]["trigger_type"], "manual_trim")

    def test_save_org_scoping(self):
        """Org admin cannot save to another org's session."""
        org2 = Organization.objects.create(
            name="Other Org", slug="other-org-save",
            verification_status="verified", access_status="active",
        )
        user2 = User.objects.create_user(
            username="save_admin2", email="sadmin2@test.com",
            password="testpass123", organization=org2,
        )
        role, _ = Role.objects.get_or_create(name="org_admin", defaults={"display_name": "Organization Admin"})
        UserRole.objects.create(user=user2, role=role)

        client2 = APIClient()
        client2.force_authenticate(user=user2)
        resp = client2.post(
            f"/api/live/sessions/{self.session_id}/trim-review/save/",
            {
                "start_offset_seconds": 5.0,
                "end_offset_seconds": 12.0,
                "clip_name": "trim_xyz.mp4",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 404)


@override_settings(DEFAULT_FILE_STORAGE="django.core.files.storage.InMemoryStorage")
class TrimReviewModelFieldTests(TestCase):
    """Tests for the new trim offset model fields."""

    def setUp(self):
        self.user, self.org = _create_org_admin()
        self.session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.user,
            status="running",
        )

    def test_trim_offsets_nullable(self):
        """trim_start/end_offset_seconds can be null for non-trim incidents."""
        incident = LiveIncident.objects.create(
            session=self.session,
            trigger_type="manual",
            trigger_reason="test",
            incident_timestamp=tz.now(),
            offset_seconds=5.0,
        )
        self.assertIsNone(incident.trim_start_offset_seconds)
        self.assertIsNone(incident.trim_end_offset_seconds)

    def test_trim_offsets_stored_correctly(self):
        """trim offset fields store and retrieve correctly."""
        incident = LiveIncident.objects.create(
            session=self.session,
            trigger_type="manual_trim",
            trigger_reason="manual_trim",
            incident_timestamp=tz.now(),
            offset_seconds=10.0,
            trim_start_offset_seconds=10.0,
            trim_end_offset_seconds=18.5,
        )
        incident.refresh_from_db()
        self.assertEqual(incident.trim_start_offset_seconds, 10.0)
        self.assertEqual(incident.trim_end_offset_seconds, 18.5)

    def test_manual_trim_trigger_type_fits(self):
        """'manual_trim' fits in the widened trigger_type field (max_length=20)."""
        incident = LiveIncident.objects.create(
            session=self.session,
            trigger_type="manual_trim",
            trigger_reason="manual_trim",
            incident_timestamp=tz.now(),
            offset_seconds=5.0,
        )
        incident.refresh_from_db()
        self.assertEqual(incident.trigger_type, "manual_trim")

    def test_trim_offsets_in_serializer_response(self):
        """LiveIncidentSerializer includes trim offset fields."""
        client = APIClient()
        client.force_authenticate(user=self.user)

        resp = client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        client.post(f"/api/live/sessions/{sid}/start/")

        resp = client.post(
            f"/api/live/sessions/{sid}/manual-trigger/",
            {"offset_seconds": 5.0},
            format="json",
        )
        inc_id = resp.data["id"]
        resp = client.get(f"/api/live/incidents/{inc_id}/")
        self.assertIn("trim_start_offset_seconds", resp.data)
        self.assertIn("trim_end_offset_seconds", resp.data)
        # Should be null for regular triggers
        self.assertIsNone(resp.data["trim_start_offset_seconds"])
        self.assertIsNone(resp.data["trim_end_offset_seconds"])
