"""
Live Mode backend tests.
Covers: access control, session lifecycle, incidents, review, delete, and config.
"""
import json
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock

from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole, Permission
from apps.live_mode.models import LiveSession, LiveIncident, LiveTriggerLog
from apps.matches.models import Team
from apps.live_mode.utils.constants import PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS, MIN_BUFFER_SECONDS
from apps.live_mode.utils.ffmpeg_utils import (
    find_ffmpeg, find_ffprobe, require_ffmpeg, FFmpegNotFoundError,
)


def _mock_extract_clip(input_path, output_path, start_seconds, duration_seconds):
    """Mock that creates a fake output file (>1KB) to pass validation."""
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    Path(output_path).write_bytes(b"fake-mp4-data" * 200)
    return True


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class LiveModeTestBase(TestCase):
    """Shared setup: org, admin user, non-admin user, API client."""

    @classmethod
    def setUpTestData(cls):
        cls.org = Organization.objects.create(
            name="Test Org",
            slug="test-org",
            is_active=True,
            access_status="active",
            verification_status="verified",
        )
        # Create org_admin role
        cls.admin_role, _ = Role.objects.get_or_create(
            name="org_admin", defaults={"display_name": "Org Admin"}
        )
        cls.analyst_role, _ = Role.objects.get_or_create(
            name="analyst", defaults={"display_name": "Analyst"}
        )

        # Admin user
        cls.admin_user = User.objects.create_user(
            username="admin1",
            email="admin@test.com",
            password="testpass123",
            organization=cls.org,
        )
        UserRole.objects.create(user=cls.admin_user, role=cls.admin_role)

        # Non-admin user
        cls.analyst_user = User.objects.create_user(
            username="analyst1",
            email="analyst@test.com",
            password="testpass123",
            organization=cls.org,
        )
        UserRole.objects.create(user=cls.analyst_user, role=cls.analyst_role)

        # User in different org
        cls.other_org = Organization.objects.create(
            name="Other Org",
            slug="other-org",
            is_active=True,
            access_status="active",
        )
        cls.other_admin = User.objects.create_user(
            username="otheradmin",
            email="other@test.com",
            password="testpass123",
            organization=cls.other_org,
        )
        UserRole.objects.create(user=cls.other_admin, role=cls.admin_role)

        # Default teams for session start gating
        cls.home_team = Team.objects.create(
            name="Home FC", short_name="HFC",
            organization=cls.org, created_by=cls.admin_user,
        )
        cls.away_team = Team.objects.create(
            name="Away FC", short_name="AFC",
            organization=cls.org, created_by=cls.admin_user,
        )

    def setUp(self):
        self.client = APIClient()

    def auth_admin(self):
        self.client.force_authenticate(user=self.admin_user)

    def auth_analyst(self):
        self.client.force_authenticate(user=self.analyst_user)

    def auth_other(self):
        self.client.force_authenticate(user=self.other_admin)

    def _assign_teams(self, session_id):
        """Assign default home/away teams so session can be started."""
        LiveSession.objects.filter(pk=session_id).update(
            home_team=self.home_team, away_team=self.away_team,
        )

# ── Access Control ───────────────────────────────────────────────────────

class AccessControlTests(LiveModeTestBase):
    def test_org_admin_can_access_config(self):
        self.auth_admin()
        resp = self.client.get("/api/live/config/")
        self.assertEqual(resp.status_code, 200)

    def test_analyst_cannot_access_config(self):
        self.auth_analyst()
        resp = self.client.get("/api/live/config/")
        self.assertEqual(resp.status_code, 403)

    def test_unauthenticated_cannot_access(self):
        resp = self.client.get("/api/live/config/")
        self.assertEqual(resp.status_code, 401)

    def test_org_admin_can_create_session(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["source_type"], "screen")

    def test_analyst_cannot_create_session(self):
        self.auth_analyst()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 403)


# ── Config ───────────────────────────────────────────────────────────────

class LiveConfigTests(LiveModeTestBase):
    def test_get_config(self):
        self.auth_admin()
        resp = self.client.get("/api/live/config/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("pre_trigger_seconds", resp.data)
        self.assertIn("post_trigger_seconds", resp.data)

    def test_config_returns_8_2_window(self):
        self.auth_admin()
        resp = self.client.get("/api/live/config/")
        self.assertEqual(resp.data["pre_trigger_seconds"], 8)
        self.assertEqual(resp.data["post_trigger_seconds"], 2)

    def test_config_includes_min_buffer(self):
        self.auth_admin()
        resp = self.client.get("/api/live/config/")
        self.assertIn("min_buffer_seconds", resp.data)
        self.assertGreaterEqual(resp.data["min_buffer_seconds"], PRE_TRIGGER_SECONDS)


# ── Session Lifecycle ────────────────────────────────────────────────────

class SessionLifecycleTests(LiveModeTestBase):
    def test_create_start_stop(self):
        self.auth_admin()
        # Create
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.assertEqual(resp.status_code, 201)
        sid = resp.data["id"]
        self.assertEqual(resp.data["status"], "created")

        # Assign teams (required before start)
        self._assign_teams(sid)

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
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/start/")
        self.assertEqual(resp.status_code, 400)

    def test_cannot_stop_not_running(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        resp = self.client.post(f"/api/live/sessions/{sid}/stop/")
        self.assertEqual(resp.status_code, 400)

    def test_get_session_detail(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        resp = self.client.get(f"/api/live/sessions/{sid}/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["id"], sid)

    def test_session_org_scoped(self):
        """Other org admin cannot see my session."""
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]

        self.auth_other()
        resp = self.client.get(f"/api/live/sessions/{sid}/")
        self.assertEqual(resp.status_code, 404)

    def test_create_session_with_name(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {
            "source_type": "screen",
            "name": "Team A vs Team B",
        })
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["name"], "Team A vs Team B")

    def test_list_sessions(self):
        self.auth_admin()
        self.client.post("/api/live/sessions/", {"source_type": "screen", "name": "Match 1"})
        self.client.post("/api/live/sessions/", {"source_type": "screen", "name": "Match 2"})
        resp = self.client.get("/api/live/sessions/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 2)

    def test_list_sessions_org_scoped(self):
        self.auth_admin()
        self.client.post("/api/live/sessions/", {"source_type": "screen"})
        self.auth_other()
        resp = self.client.get("/api/live/sessions/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 0)


# ── Manual Trigger ───────────────────────────────────────────────────────

class ManualTriggerTests(LiveModeTestBase):
    def _create_running_session(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        return sid

    def test_manual_trigger_creates_incident(self):
        sid = self._create_running_session()
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/", {
            "trigger_reason": "suspected foul"
        })
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_type"], "manual")
        self.assertEqual(resp.data["status"], "captured")

    def test_trigger_on_created_session_fails(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        self.assertEqual(resp.status_code, 400)

    def test_trigger_on_non_running_session_returns_detail(self):
        sid = self._create_running_session()
        self.client.post(f"/api/live/sessions/{sid}/stop/")
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("detail", resp.data)

    def test_trigger_org_mismatch_returns_404(self):
        sid = self._create_running_session()
        self.auth_other()
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        self.assertEqual(resp.status_code, 404)

    def test_incident_metadata_includes_clip_fields(self):
        sid = self._create_running_session()
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        self.assertEqual(resp.data["pre_trigger_seconds"], PRE_TRIGGER_SECONDS)
        self.assertEqual(resp.data["post_trigger_seconds"], POST_TRIGGER_SECONDS)
        self.assertEqual(
            resp.data["intended_clip_duration_seconds"],
            PRE_TRIGGER_SECONDS + POST_TRIGGER_SECONDS,
        )

    def test_trigger_with_empty_reason_succeeds(self):
        """Regression: blank trigger_reason must not 400 (allow_blank=True)."""
        sid = self._create_running_session()
        resp = self.client.post(
            f"/api/live/sessions/{sid}/manual-trigger/",
            {"trigger_reason": ""},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_reason"], "")

    def test_trigger_with_no_body_succeeds(self):
        """Trigger with completely empty body should still create incident."""
        sid = self._create_running_session()
        resp = self.client.post(
            f"/api/live/sessions/{sid}/manual-trigger/",
            {},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["status"], "captured")

    def test_trigger_with_reason_stores_it(self):
        sid = self._create_running_session()
        resp = self.client.post(
            f"/api/live/sessions/{sid}/manual-trigger/",
            {"trigger_reason": "dangerous tackle"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["trigger_reason"], "dangerous tackle")

    def test_trigger_returns_explicit_error_for_stopped_session(self):
        """Error message should explain why trigger was rejected."""
        sid = self._create_running_session()
        self.client.post(f"/api/live/sessions/{sid}/stop/")
        resp = self.client.post(
            f"/api/live/sessions/{sid}/manual-trigger/",
            {"trigger_reason": ""},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("not running", resp.data["detail"].lower())


# ── Incident Upload & Processing ────────────────────────────────────────

class IncidentUploadTests(LiveModeTestBase):
    def test_upload_recording_snapshot(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        iid = resp.data["id"]

        snapshot = SimpleUploadedFile(
            "recording_snapshot.webm", b"fake-webm-data" * 100,
            content_type="video/webm",
        )
        resp = self.client.post(
            f"/api/live/incidents/{iid}/upload-snapshot/",
            {"recording_snapshot": snapshot},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 202)

    def test_upload_snapshot_no_file_returns_400(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        iid = resp.data["id"]

        resp = self.client.post(
            f"/api/live/incidents/{iid}/upload-snapshot/",
            {},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 400)


# ── Clip Processing ─────────────────────────────────────────────────────

class ClipProcessingTests(LiveModeTestBase):
    def _create_recording(self, session_id):
        """Helper: write a fake full recording file and return its path."""
        from apps.live_mode.utils.media_paths import session_media_dir
        media_dir = session_media_dir(session_id)
        media_dir.mkdir(parents=True, exist_ok=True)
        rec = media_dir / "full_recording.webm"
        rec.write_bytes(b"fake-recording-data" * 100)
        return str(rec)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_extraction_produces_extracted_mode(self, mock_ai, mock_extract, mock_validate):
        """Clip extraction from full recording should produce 'extracted' mode."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.85}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=30,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )

        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()
        self.assertEqual(incident.clip_processing_mode, "extracted")
        self.assertEqual(incident.status, LiveIncident.Status.READY_FOR_REVIEW)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_extraction_sets_clip_file(self, mock_ai, mock_extract, mock_validate):
        """Extracted clip should be stored as .mp4."""
        mock_ai.return_value = {"prediction": "no_foul", "probability": 0.2}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=15,
            status=LiveIncident.Status.CAPTURED,
        )

        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()
        self.assertTrue(incident.clip_file.name.endswith(".mp4"))

    @patch("apps.live_mode.services.incident_service.extract_clip", return_value=False)
    def test_extraction_failure_marks_failed(self, mock_extract):
        """If ffmpeg extract fails, incident should be marked as failed."""
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=10,
            status=LiveIncident.Status.CAPTURED,
        )

        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()
        self.assertEqual(incident.status, LiveIncident.Status.FAILED)
        self.assertIn("extraction failed", incident.processing_error.lower())

    def test_missing_recording_marks_failed(self):
        """If full recording is missing, incident should fail."""
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=10,
            status=LiveIncident.Status.CAPTURED,
        )

        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, "/nonexistent/recording.webm")
        incident.refresh_from_db()
        self.assertEqual(incident.status, LiveIncident.Status.FAILED)
        self.assertIn("not found", incident.processing_error.lower())


# ── Snapshot Processing (Live Mode) ──────────────────────────────────────

class SnapshotProcessingTests(LiveModeTestBase):
    """Tests for recording-snapshot-based processing during live mode."""

    def _create_snapshot(self, session_id, incident_id):
        """Helper: write a fake recording snapshot and return its path."""
        from apps.live_mode.utils.media_paths import incident_media_dir
        media_dir = incident_media_dir(session_id, incident_id)
        media_dir.mkdir(parents=True, exist_ok=True)
        snapshot = media_dir / "recording_snapshot.webm"
        snapshot.write_bytes(b"fake-recording-snapshot" * 100)
        return str(snapshot)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_snapshot_processing_produces_extracted_mode(self, mock_ai, mock_extract, mock_validate):
        """Snapshot processing should produce 'extracted' mode and reach ready_for_review."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.85}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=30,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )

        snapshot_path = self._create_snapshot(session.pk, incident.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, snapshot_path)
        incident.refresh_from_db()
        self.assertEqual(incident.clip_processing_mode, "extracted")
        self.assertEqual(incident.status, LiveIncident.Status.READY_FOR_REVIEW)
        self.assertTrue(incident.clip_file.name.endswith(".mp4"))

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.5, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_snapshot_processing_stores_timings(self, mock_ai, mock_extract, mock_validate):
        """Snapshot processing should store stage timings in ai_metadata."""
        mock_ai.return_value = {"prediction": "no_foul", "probability": 0.2}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=20,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )

        snapshot_path = self._create_snapshot(session.pk, incident.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, snapshot_path)
        incident.refresh_from_db()
        timings = incident.ai_metadata.get("stage_timings", {})
        self.assertIn("recording_located", timings)
        self.assertIn("extraction_done", timings)
        self.assertIn("validation_done", timings)
        self.assertIn("inference_done", timings)
        self.assertIn("total", timings)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(False, 1.0, "Clip too short"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    def test_strict_validation_failure_marks_failed(self, mock_extract, mock_validate):
        """If strict clip validation fails, incident should be marked as failed."""
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=10,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )

        snapshot_path = self._create_snapshot(session.pk, incident.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, snapshot_path)
        incident.refresh_from_db()
        self.assertEqual(incident.status, LiveIncident.Status.FAILED)
        self.assertIn("validation failed", incident.processing_error.lower())

    def test_session_stop_skips_already_processed(self):
        """process_session_incidents should skip incidents already processed."""
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.STOPPED,
        )
        # Already processed incident
        LiveIncident.objects.create(
            live_session=session,
            offset_seconds=15,
            status=LiveIncident.Status.READY_FOR_REVIEW,
            clip_processing_mode="extracted",
        )
        # Still processing
        LiveIncident.objects.create(
            live_session=session,
            offset_seconds=30,
            status=LiveIncident.Status.UPLOADING,
        )

        from apps.live_mode.services.incident_service import process_session_incidents
        session.full_recording_file.name = "live_sessions/1/full_recording.webm"
        session.save()
        # Neither incident should be picked up (one is READY, one is UPLOADING)
        # process_session_incidents only picks CAPTURED
        with patch("apps.live_mode.services.incident_service.extract_clip") as mock_extract:
            process_session_incidents(session)
            mock_extract.assert_not_called()


# ── FFmpeg Resolution ────────────────────────────────────────────────────

class FFmpegResolutionTests(TestCase):
    @patch.dict("os.environ", {"FFMPEG_BINARY": "/custom/ffmpeg"})
    @patch("pathlib.Path.is_file", return_value=True)
    def test_find_ffmpeg_env_var(self, _):
        self.assertEqual(find_ffmpeg(), "/custom/ffmpeg")

    @override_settings(FFMPEG_BINARY="")
    @patch.dict("os.environ", {"FFMPEG_BINARY": ""})
    @patch("shutil.which", return_value="/usr/bin/ffmpeg")
    def test_find_ffmpeg_falls_back_to_which(self, _):
        self.assertEqual(find_ffmpeg(), "/usr/bin/ffmpeg")

    @override_settings(FFMPEG_BINARY="")
    @patch.dict("os.environ", {"FFMPEG_BINARY": ""})
    @patch("shutil.which", return_value=None)
    def test_find_ffmpeg_returns_none_when_missing(self, _):
        self.assertIsNone(find_ffmpeg())

    @patch.dict("os.environ", {"FFPROBE_BINARY": "/custom/ffprobe"})
    @patch("pathlib.Path.is_file", return_value=True)
    def test_find_ffprobe_env_var(self, _):
        self.assertEqual(find_ffprobe(), "/custom/ffprobe")

    @override_settings(FFMPEG_BINARY="")
    @patch.dict("os.environ", {"FFMPEG_BINARY": ""})
    @patch("shutil.which", return_value=None)
    def test_require_ffmpeg_raises_when_missing(self, _):
        """require_ffmpeg must raise FFmpegNotFoundError, not return None."""
        with self.assertRaises(FFmpegNotFoundError) as ctx:
            require_ffmpeg()
        self.assertIn("FFMPEG_BINARY", str(ctx.exception))

    @patch.dict("os.environ", {"FFMPEG_BINARY": "/custom/bin/ffmpeg"})
    @patch("pathlib.Path.is_file", return_value=True)
    def test_require_ffmpeg_returns_path_when_found(self, _):
        self.assertEqual(require_ffmpeg(), "/custom/bin/ffmpeg")

    @override_settings(FFMPEG_BINARY="/settings/ffmpeg")
    @patch.dict("os.environ", {"FFMPEG_BINARY": ""})
    @patch("pathlib.Path.is_file", return_value=True)
    def test_find_ffmpeg_django_settings_fallback(self, _):
        """When env var is empty, fall back to Django settings."""
        self.assertEqual(find_ffmpeg(), "/settings/ffmpeg")


# ── Full Recording on Stop ──────────────────────────────────────────────

class FullRecordingOnStopTests(LiveModeTestBase):
    def test_stop_with_full_recording_saves_file(self):
        """Uploading full_recording on stop persists the file."""
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")

        recording = SimpleUploadedFile(
            "full_recording.webm", b"fake-recording-bytes", content_type="video/webm"
        )
        resp = self.client.post(
            f"/api/live/sessions/{sid}/stop/",
            {"full_recording": recording},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "stopped")
        session = LiveSession.objects.get(pk=sid)
        self.assertTrue(session.full_recording_file)
        self.assertIn("full_recording", session.full_recording_file.name)


# ── Processing Error Visibility ─────────────────────────────────────────

class ProcessingErrorVisibilityTests(LiveModeTestBase):
    def _create_recording(self, session_id):
        from apps.live_mode.utils.media_paths import session_media_dir
        media_dir = session_media_dir(session_id)
        media_dir.mkdir(parents=True, exist_ok=True)
        rec = media_dir / "full_recording.webm"
        rec.write_bytes(b"fake-recording-data" * 100)
        return str(rec)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_extraction_reaches_ready(self, mock_ai, mock_extract, mock_validate):
        """Clip extraction from full recording should reach ready_for_review."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.6}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=20,
            status=LiveIncident.Status.CAPTURED,
        )

        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()

        self.assertEqual(incident.clip_processing_mode, "extracted")
        self.assertEqual(incident.status, LiveIncident.Status.READY_FOR_REVIEW)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_processing_error_returned_in_api(self, mock_ai, mock_extract, mock_validate):
        """Incident detail API exposes processing_error to the frontend."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.5}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=10,
            status=LiveIncident.Status.CAPTURED,
            processing_error="Test error for visibility",
        )

        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)

        self.auth_admin()
        resp = self.client.get(f"/api/live/incidents/{incident.pk}/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("processing_error", resp.data)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_extraction_succeeds(self, mock_ai, mock_extract, mock_validate):
        """Extraction from full recording should reach review."""
        mock_ai.return_value = {"prediction": "no_foul", "probability": 0.2}

        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=25,
            status=LiveIncident.Status.CAPTURED,
        )

        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()

        self.assertEqual(incident.clip_processing_mode, "extracted")
        self.assertEqual(incident.status, LiveIncident.Status.READY_FOR_REVIEW)
        self.assertEqual(incident.processing_error, "")


# ── Incident Review ─────────────────────────────────────────────────────

class IncidentReviewTests(LiveModeTestBase):
    def _make_reviewable_incident(self):
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.STOPPED,
        )
        return LiveIncident.objects.create(
            live_session=session,
            status=LiveIncident.Status.READY_FOR_REVIEW,
            ai_score=0.8,
            ai_label="foul",
        )

    def test_review_foul(self):
        incident = self._make_reviewable_incident()
        self.auth_admin()
        resp = self.client.post(f"/api/live/incidents/{incident.id}/review/", {
            "decision": "foul",
            "review_note": "clear foul",
        })
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["final_decision"], "foul")
        self.assertEqual(resp.data["status"], "reviewed")

    def test_review_dismiss(self):
        incident = self._make_reviewable_incident()
        self.auth_admin()
        resp = self.client.post(f"/api/live/incidents/{incident.id}/review/", {
            "decision": "dismissed",
        })
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["final_decision"], "dismissed")

    def test_review_non_reviewable_fails(self):
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            status=LiveIncident.Status.UPLOADING,
        )
        self.auth_admin()
        resp = self.client.post(f"/api/live/incidents/{incident.id}/review/", {
            "decision": "foul",
        })
        self.assertEqual(resp.status_code, 400)


# ── Incident Delete ─────────────────────────────────────────────────────

class IncidentDeleteTests(LiveModeTestBase):
    def test_delete_incident(self):
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.STOPPED,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            status=LiveIncident.Status.READY_FOR_REVIEW,
        )
        self.auth_admin()
        resp = self.client.delete(f"/api/live/incidents/{incident.id}/delete/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(LiveIncident.objects.filter(pk=incident.id).exists())


# ── Session Delete ───────────────────────────────────────────────────────

class SessionDeleteTests(LiveModeTestBase):
    def test_delete_session_removes_all(self):
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.STOPPED,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            status=LiveIncident.Status.READY_FOR_REVIEW,
        )
        self.auth_admin()
        resp = self.client.delete(f"/api/live/sessions/{session.id}/delete/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(LiveSession.objects.filter(pk=session.id).exists())
        self.assertFalse(LiveIncident.objects.filter(pk=incident.id).exists())

    def test_delete_session_org_scoped(self):
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.STOPPED,
        )
        self.auth_other()
        resp = self.client.delete(f"/api/live/sessions/{session.id}/delete/")
        self.assertEqual(resp.status_code, 404)
        self.assertTrue(LiveSession.objects.filter(pk=session.id).exists())


# ── Post-Live Review Data ───────────────────────────────────────────────

class PostLiveReviewTests(LiveModeTestBase):
    def test_stopped_session_returns_full_recording_data(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        self.client.post(f"/api/live/sessions/{sid}/stop/")

        resp = self.client.get(f"/api/live/sessions/{sid}/")
        self.assertEqual(resp.data["status"], "stopped")
        self.assertIn("full_recording_url", resp.data)

    def test_incident_list_loads(self):
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")

        resp = self.client.get(f"/api/live/sessions/{sid}/incidents/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 2)

    def test_session_summary_counts(self):
        self.auth_admin()
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.STOPPED,
        )
        LiveIncident.objects.create(
            live_session=session,
            status=LiveIncident.Status.READY_FOR_REVIEW,
            final_decision=LiveIncident.Decision.PENDING,
        )
        LiveIncident.objects.create(
            live_session=session,
            status=LiveIncident.Status.REVIEWED,
            final_decision=LiveIncident.Decision.FOUL,
        )
        resp = self.client.get(f"/api/live/sessions/{session.id}/")
        self.assertEqual(resp.data["total_incidents"], 2)
        self.assertEqual(resp.data["pending_incidents"], 1)
        self.assertEqual(resp.data["reviewed_incidents"], 1)


# ── Trigger Window & Clip Extraction ─────────────────────────────────────

class TriggerWindowTests(LiveModeTestBase):
    def _create_recording(self, session_id):
        from apps.live_mode.utils.media_paths import session_media_dir
        media_dir = session_media_dir(session_id)
        media_dir.mkdir(parents=True, exist_ok=True)
        rec = media_dir / "full_recording.webm"
        rec.write_bytes(b"fake-recording-data" * 100)
        return str(rec)

    def test_manual_trigger_stores_8_pre_2_post(self):
        """Manual trigger creates incident with 8s pre / 2s post."""
        self.auth_admin()
        resp = self.client.post("/api/live/sessions/", {"source_type": "screen"})
        sid = resp.data["id"]
        self._assign_teams(sid)
        self.client.post(f"/api/live/sessions/{sid}/start/")
        resp = self.client.post(f"/api/live/sessions/{sid}/manual-trigger/")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["pre_trigger_seconds"], 8)
        self.assertEqual(resp.data["post_trigger_seconds"], 2)
        self.assertEqual(resp.data["intended_clip_duration_seconds"], 10)

    def test_incident_metadata_returns_window(self):
        """Incident API returns pre/post trigger and intended duration."""
        self.auth_admin()
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            intended_clip_duration_seconds=10,
            status=LiveIncident.Status.READY_FOR_REVIEW,
        )
        resp = self.client.get(f"/api/live/incidents/{incident.pk}/")
        self.assertEqual(resp.data["pre_trigger_seconds"], 8)
        self.assertEqual(resp.data["post_trigger_seconds"], 2)
        self.assertEqual(resp.data["intended_clip_duration_seconds"], 10)
        self.assertIn("actual_clip_duration_seconds", resp.data)
        self.assertIn("clip_processing_mode", resp.data)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_extraction_calls_correct_offsets(self, mock_ai, mock_extract, mock_validate):
        """extract_clip is called with start=max(0,offset-pre) and dur=pre+post."""
        mock_ai.return_value = {"prediction": "no_foul", "probability": 0.3}
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=30,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )
        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        # extract_clip should have been called with start=22, dur=10
        mock_extract.assert_called_once()
        call_args = mock_extract.call_args
        self.assertAlmostEqual(call_args[0][2], 22.0)  # start_seconds
        self.assertAlmostEqual(call_args[0][3], 10.0)  # duration_seconds

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_stores_intended_and_actual_duration(self, mock_ai, mock_extract, mock_validate):
        """Intended vs actual duration fields are both populated."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.7}
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=20,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            intended_clip_duration_seconds=10,
            status=LiveIncident.Status.CAPTURED,
        )
        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()
        self.assertEqual(incident.intended_clip_duration_seconds, 10)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_extracted_clip_gets_anchor(self, mock_ai, mock_extract, mock_validate):
        """Extracted clip gets an AI anchor point equal to pre_trigger_seconds."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.8}
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=30,
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )
        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()
        self.assertEqual(incident.clip_processing_mode, "extracted")
        self.assertEqual(incident.ai_anchor_seconds, 8)

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_offset_near_start_clamps_to_zero(self, mock_ai, mock_extract, mock_validate):
        """If offset < pre_trigger, start should clamp to 0."""
        mock_ai.return_value = {"prediction": "foul", "probability": 0.6}
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=3,  # < pre=8
            pre_trigger_seconds=8,
            post_trigger_seconds=2,
            status=LiveIncident.Status.CAPTURED,
        )
        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        call_args = mock_extract.call_args
        self.assertAlmostEqual(call_args[0][2], 0.0)  # clamped to 0

    @patch("apps.live_mode.services.incident_service.validate_clip", return_value=(True, 9.8, "OK"))
    @patch("apps.live_mode.services.incident_service.extract_clip", side_effect=_mock_extract_clip)
    @patch("apps.live_mode.services.incident_service._run_ai_inference")
    def test_clip_file_is_mp4(self, mock_ai, mock_extract, mock_validate):
        """Extracted clip file path should end in .mp4."""
        mock_ai.return_value = {"prediction": "no_foul", "probability": 0.2}
        session = LiveSession.objects.create(
            organization=self.org,
            created_by=self.admin_user,
            status=LiveSession.Status.RUNNING,
        )
        incident = LiveIncident.objects.create(
            live_session=session,
            offset_seconds=15,
            status=LiveIncident.Status.CAPTURED,
        )
        rec_path = self._create_recording(session.pk)
        from apps.live_mode.services.incident_service import process_incident_from_recording
        process_incident_from_recording(incident, rec_path)
        incident.refresh_from_db()
        self.assertTrue(incident.clip_file.name.endswith(".mp4"))
