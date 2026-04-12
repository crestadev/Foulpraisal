"""
V1 Business Flow Tests — Permission, Delete Policy, Event Import, Audit.
Tests the critical invariants established in the V1 hardening phase.
"""
import tempfile
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole, AuditLog
from apps.roles_permissions.role_constants import (
    SYSTEM_OWNER, ORG_ADMIN, REFEREE, ANALYST,
    ROLE_PERMISSIONS, ALL_ROLES,
)
from apps.roles_permissions.permission_service import (
    get_role_name, is_org_admin, is_referee, is_analyst, is_system_owner,
    can_access_match, can_create_match, can_update_match,
    can_archive_match, can_hard_delete_temporary, can_hard_delete_any,
    can_delete_team, can_delete_live_session, can_delete_live_incident,
    can_publish_match, can_view_live, can_operate_live,
    can_review_incidents, can_manage_members,
    is_match_visible_to_public, is_match_visible_to_user,
)
from apps.matches.models import Match, Team, MatchEvent, MatchTeamAssignment
from apps.live_mode.models import LiveSession, LiveIncident, LiveMatchEvent


# ═══════════════════════════════════════════════════════════════════════
# Fixtures
# ═══════════════════════════════════════════════════════════════════════

@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class V1TestBase(TestCase):
    """Shared fixtures: org, 4 role users, teams, matches, sessions."""

    @classmethod
    def setUpTestData(cls):
        # ── Org ──
        cls.org = Organization.objects.create(
            name="Test FC", slug="test-fc",
            is_active=True, access_status="active",
            verification_status="verified",
        )
        cls.other_org = Organization.objects.create(
            name="Other FC", slug="other-fc",
            is_active=True, access_status="active",
        )

        # ── Roles ──
        cls.roles = {}
        for role_name in ALL_ROLES:
            cls.roles[role_name], _ = Role.objects.get_or_create(
                name=role_name,
                defaults={"display_name": role_name.replace("_", " ").title()},
            )

        # ── Users ──
        cls.sys_owner = cls._make_user("sysowner", cls.org, is_system_owner=True)
        cls.admin = cls._make_user("admin", cls.org, role=ORG_ADMIN)
        cls.official = cls._make_user("official", cls.org, role=REFEREE)
        cls.analyst = cls._make_user("analyst", cls.org, role=ANALYST)
        cls.other_user = cls._make_user("other", cls.other_org, role=ORG_ADMIN)

        # ── Teams ──
        cls.team_a = Team.objects.create(
            name="Team A", organization=cls.org, created_by=cls.admin,
        )
        cls.team_b = Team.objects.create(
            name="Team B", organization=cls.org, created_by=cls.official,
        )
        cls.other_team = Team.objects.create(
            name="Other Team", organization=cls.other_org, created_by=cls.other_user,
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

    def _make_match(self, title="Test Match", org=None, uploaded_by=None,
                    status="uploaded", visibility="org_only", is_archived=False,
                    imported_from_live_at=None, live_session=None):
        return Match.objects.create(
            title=title,
            organization=org or self.org,
            uploaded_by=uploaded_by or self.admin,
            status=status,
            visibility=visibility,
            is_archived=is_archived,
            imported_from_live_at=imported_from_live_at,
            live_session=live_session,
        )

    def _make_session(self, user=None, org=None, status="stopped"):
        return LiveSession.objects.create(
            organization=org or self.org,
            created_by=user or self.official,
            status=status,
        )


# ═══════════════════════════════════════════════════════════════════════
# 1. Role Resolution Tests
# ═══════════════════════════════════════════════════════════════════════

class RoleResolutionTests(V1TestBase):

    def test_system_owner_role(self):
        self.assertEqual(get_role_name(self.sys_owner), SYSTEM_OWNER)
        self.assertTrue(is_system_owner(self.sys_owner))

    def test_org_admin_role(self):
        self.assertEqual(get_role_name(self.admin), ORG_ADMIN)
        self.assertTrue(is_org_admin(self.admin))

    def test_referee_role(self):
        self.assertEqual(get_role_name(self.official), REFEREE)
        self.assertTrue(is_referee(self.official))

    def test_analyst_role(self):
        self.assertEqual(get_role_name(self.analyst), ANALYST)
        self.assertTrue(is_analyst(self.analyst))

    def test_all_roles_count(self):
        self.assertEqual(len(ALL_ROLES), 6)
        self.assertIn(REFEREE, ALL_ROLES)


# ═══════════════════════════════════════════════════════════════════════
# 2. Permission Matrix Tests
# ═══════════════════════════════════════════════════════════════════════

class PermissionMatrixTests(V1TestBase):
    """Verify ROLE_PERMISSIONS follows V1 spec."""

    def test_referee_no_teams_manage(self):
        perms = ROLE_PERMISSIONS[REFEREE]
        self.assertTrue(all("teams.manage" not in p for p in perms))

    def test_referee_no_delete_perms(self):
        perms = ROLE_PERMISSIONS[REFEREE]
        self.assertTrue(all("matches.delete" not in p for p in perms))
        self.assertTrue(all("teams.delete" not in p for p in perms))

    def test_analyst_no_teams_manage(self):
        perms = ROLE_PERMISSIONS[ANALYST]
        self.assertTrue(all("teams.manage" not in p for p in perms))

    def test_analyst_has_live_view_and_review(self):
        perms = ROLE_PERMISSIONS[ANALYST]
        self.assertTrue(any("live.view" in p for p in perms))
        self.assertTrue(any("live.review" in p for p in perms))

    def test_analyst_no_live_operate(self):
        perms = ROLE_PERMISSIONS[ANALYST]
        self.assertTrue(all("live.operate" not in p for p in perms))

    def test_org_admin_has_delete_perms(self):
        perms = ROLE_PERMISSIONS[ORG_ADMIN]
        self.assertTrue(any("matches.delete" in p for p in perms))
        self.assertTrue(any("teams.delete" in p for p in perms))

    def test_org_admin_can_publish(self):
        perms = ROLE_PERMISSIONS[ORG_ADMIN]
        self.assertTrue(any("publish.manage" in p for p in perms))

    def test_referee_cannot_manage_members(self):
        perms = ROLE_PERMISSIONS[REFEREE]
        self.assertTrue(all("members.view" not in p for p in perms))
        self.assertTrue(all("members.manage" not in p for p in perms))

    def test_analyst_cannot_manage_members(self):
        perms = ROLE_PERMISSIONS[ANALYST]
        self.assertTrue(all("members.view" not in p for p in perms))
        self.assertTrue(all("members.manage" not in p for p in perms))


# ═══════════════════════════════════════════════════════════════════════
# 3. Delete / Archive Policy Tests
# ═══════════════════════════════════════════════════════════════════════

class DeletePolicyTests(V1TestBase):
    """Verify the strict 3-tier delete policy."""

    # ── Match Archive ─────────────────────────────────────────────

    def test_admin_can_archive_own_org_match(self):
        m = self._make_match()
        self.assertTrue(can_archive_match(self.admin, m))

    def test_official_cannot_archive(self):
        m = self._make_match()
        self.assertFalse(can_archive_match(self.official, m))

    def test_analyst_cannot_archive(self):
        m = self._make_match()
        self.assertFalse(can_archive_match(self.analyst, m))

    def test_cross_org_cannot_archive(self):
        m = self._make_match()
        self.assertFalse(can_archive_match(self.other_user, m))

    # ── Match Hard Delete (temporary) ────────────────────────────

    def test_admin_can_hard_delete_unfinalized(self):
        m = self._make_match(status="uploaded")
        self.assertTrue(can_hard_delete_temporary(self.admin, m))

    def test_admin_can_hard_delete_finalized(self):
        m = self._make_match(status="completed")
        self.assertTrue(can_hard_delete_temporary(self.admin, m))

    def test_admin_can_hard_delete_imported(self):
        m = self._make_match(imported_from_live_at=timezone.now())
        self.assertTrue(can_hard_delete_temporary(self.admin, m))

    def test_official_cannot_hard_delete_any_match(self):
        m = self._make_match(status="uploaded")
        self.assertFalse(can_hard_delete_temporary(self.official, m))

    def test_uploader_analyst_can_delete_own_draft(self):
        m = self._make_match(uploaded_by=self.analyst, status="uploaded")
        self.assertTrue(can_hard_delete_temporary(self.analyst, m))

    def test_analyst_cannot_delete_non_own_draft(self):
        m = self._make_match(uploaded_by=self.admin, status="uploaded")
        self.assertFalse(can_hard_delete_temporary(self.analyst, m))

    def test_system_owner_can_hard_delete_any(self):
        self.assertTrue(can_hard_delete_any(self.sys_owner))

    def test_admin_cannot_hard_delete_any(self):
        self.assertFalse(can_hard_delete_any(self.admin))

    # ── Team Delete ──────────────────────────────────────────────

    def test_admin_can_delete_team(self):
        self.assertTrue(can_delete_team(self.admin, self.team_a))

    def test_official_cannot_delete_team(self):
        self.assertFalse(can_delete_team(self.official, self.team_a))

    def test_analyst_cannot_delete_team(self):
        self.assertFalse(can_delete_team(self.analyst, self.team_a))

    def test_cross_org_cannot_delete_team(self):
        self.assertFalse(can_delete_team(self.other_user, self.team_a))

    # ── Live Session Delete ──────────────────────────────────────

    def test_admin_can_delete_unimported_session(self):
        session = self._make_session()
        self.assertTrue(can_delete_live_session(self.admin, session))

    def test_official_cannot_delete_session(self):
        session = self._make_session()
        self.assertFalse(can_delete_live_session(self.official, session))

    def test_admin_cannot_delete_imported_session(self):
        session = self._make_session()
        m = self._make_match(live_session=session, imported_from_live_at=timezone.now())
        session.match = m
        session.save(update_fields=["match"])
        self.assertFalse(can_delete_live_session(self.admin, session))

    # ── Live Incident Delete ─────────────────────────────────────

    def test_official_can_delete_own_captured_incident(self):
        session = self._make_session(user=self.official)
        inc = LiveIncident.objects.create(live_session=session, status="captured")
        self.assertTrue(can_delete_live_incident(self.official, inc))

    def test_official_cannot_delete_reviewed_incident(self):
        session = self._make_session(user=self.official)
        inc = LiveIncident.objects.create(
            live_session=session, status="reviewed", final_decision="foul",
        )
        self.assertFalse(can_delete_live_incident(self.official, inc))

    def test_analyst_can_delete_failed_incident(self):
        session = self._make_session()
        inc = LiveIncident.objects.create(live_session=session, status="failed")
        self.assertTrue(can_delete_live_incident(self.analyst, inc))

    def test_analyst_cannot_delete_reviewed_incident(self):
        session = self._make_session()
        inc = LiveIncident.objects.create(
            live_session=session, status="reviewed", final_decision="foul",
        )
        self.assertFalse(can_delete_live_incident(self.analyst, inc))


# ═══════════════════════════════════════════════════════════════════════
# 4. Match Visibility Policy Tests
# ═══════════════════════════════════════════════════════════════════════

class VisibilityTests(V1TestBase):

    def test_public_match_visible_to_anonymous(self):
        m = self._make_match(visibility="public")
        self.assertTrue(is_match_visible_to_public(m))

    def test_org_only_not_visible_to_public(self):
        m = self._make_match(visibility="org_only")
        self.assertFalse(is_match_visible_to_public(m))

    def test_private_match_visible_to_uploader(self):
        m = self._make_match(visibility="private", uploaded_by=self.analyst)
        self.assertTrue(is_match_visible_to_user(self.analyst, m))

    def test_private_match_not_visible_to_other_member(self):
        m = self._make_match(visibility="private", uploaded_by=self.admin)
        self.assertFalse(is_match_visible_to_user(self.official, m))

    def test_org_only_visible_to_same_org_assigned(self):
        m = self._make_match(visibility="org_only")
        from apps.roles_permissions.models import AnalystAssignment
        AnalystAssignment.objects.create(user=self.analyst, match=m, organization=self.org)
        self.assertTrue(is_match_visible_to_user(self.analyst, m))

    def test_org_only_not_visible_to_other_org(self):
        m = self._make_match(visibility="org_only")
        self.assertFalse(is_match_visible_to_user(self.other_user, m))


# ═══════════════════════════════════════════════════════════════════════
# 5. Event Import / Source of Truth Tests
# ═══════════════════════════════════════════════════════════════════════

class EventImportTests(V1TestBase):
    """Verify _import_events creates MatchEvent records from LiveMatchEvent."""

    def test_import_events_creates_match_events(self):
        from services.post_live_import import _import_events

        session = self._make_session()
        m = self._make_match(live_session=session)

        # Create 3 live events
        now = timezone.now()
        LiveMatchEvent.objects.create(
            live_session=session, event_type="goal",
            event_timestamp=now, offset_seconds=10.0,
            primary_player_name="Player A",
        )
        LiveMatchEvent.objects.create(
            live_session=session, event_type="yellow_card",
            event_timestamp=now, offset_seconds=25.0,
        )
        LiveMatchEvent.objects.create(
            live_session=session, event_type="penalty",
            event_timestamp=now, offset_seconds=40.0,
            note="Penalty kick awarded",
        )

        count = _import_events(m, session)
        self.assertEqual(count, 3)
        self.assertEqual(m.events.count(), 3)

        # Verify mapping
        goal = m.events.get(live_event__event_type="goal")
        self.assertEqual(goal.event_type, "goal")
        self.assertEqual(goal.source, "live")
        self.assertTrue(goal.is_public)

        # Penalty maps to "note"
        pen = m.events.get(live_event__event_type="penalty")
        self.assertEqual(pen.event_type, "note")
        self.assertIn("[Penalty]", pen.note)

    def test_import_events_idempotent(self):
        """Running import twice should not create duplicate events."""
        from services.post_live_import import _import_events

        session = self._make_session()
        m = self._make_match(live_session=session)
        now = timezone.now()
        LiveMatchEvent.objects.create(
            live_session=session, event_type="goal",
            event_timestamp=now, offset_seconds=10.0,
        )

        _import_events(m, session)
        _import_events(m, session)
        self.assertEqual(m.events.count(), 1)

    def test_match_event_types_are_eleven(self):
        """MatchEvent should have exactly 11 valid types."""
        choices = [c[0] for c in MatchEvent.EventType.choices]
        expected = {
            "foul_review", "goal", "yellow_card", "red_card",
            "substitution", "kick_off", "half_time", "full_time", "note",
            "kickoff_first_half", "kickoff_second_half",
        }
        self.assertEqual(set(choices), expected)


# ═══════════════════════════════════════════════════════════════════════
# 6. Audit Log Tests
# ═══════════════════════════════════════════════════════════════════════

class AuditLogTests(V1TestBase):
    """Verify audit logging service creates records correctly."""

    def test_log_action_creates_record(self):
        from services.audit import log_action

        m = self._make_match()
        log_action(
            action="match_archive",
            actor=self.admin,
            target=m,
            old_state={"is_archived": False},
            new_state={"is_archived": True},
        )
        entry = AuditLog.objects.latest("created_at")
        self.assertEqual(entry.action, "match_archive")
        self.assertEqual(entry.actor_id, self.admin.pk)
        self.assertEqual(entry.target_type, "Match")
        self.assertEqual(entry.target_id, m.pk)
        self.assertEqual(entry.old_state, {"is_archived": False})
        self.assertEqual(entry.new_state, {"is_archived": True})

    def test_log_action_resolves_organization(self):
        from services.audit import log_action

        m = self._make_match()
        log_action(action="match_delete", actor=self.admin, target=m)
        entry = AuditLog.objects.latest("created_at")
        self.assertEqual(entry.organization_id, self.org.pk)

    def test_log_action_with_explicit_target_fields(self):
        """For post-delete logging where the object is gone."""
        from services.audit import log_action

        log_action(
            action="team_delete",
            actor=self.admin,
            target_type="Team",
            target_id=999,
            target_label="Deleted Team",
            organization=self.org,
        )
        entry = AuditLog.objects.latest("created_at")
        self.assertEqual(entry.target_type, "Team")
        self.assertEqual(entry.target_id, 999)
        self.assertEqual(entry.target_label, "Deleted Team")

    def test_log_action_does_not_raise_on_error(self):
        """Audit must never break the main operation."""
        from services.audit import log_action

        # Pass invalid action — should not raise
        log_action(action="nonexistent_action", actor=self.admin)


# ═══════════════════════════════════════════════════════════════════════
# 7. Live / Post-Live Sync Stability Tests
# ═══════════════════════════════════════════════════════════════════════

class SyncStabilityTests(V1TestBase):
    """Verify concurrency guard and idempotent sync behavior."""

    def test_match_live_import_status_default_idle(self):
        m = self._make_match()
        self.assertEqual(m.live_import_status, "idle")

    def test_finalized_match_allows_admin_delete(self):
        m = self._make_match(status="completed")
        self.assertTrue(can_hard_delete_temporary(self.admin, m))

    def test_imported_match_allows_admin_delete(self):
        m = self._make_match(imported_from_live_at=timezone.now())
        self.assertTrue(can_hard_delete_temporary(self.admin, m))

    def test_system_owner_bypasses_finalization_guard(self):
        m = self._make_match(status="completed")
        self.assertTrue(can_hard_delete_temporary(self.sys_owner, m))


# ═══════════════════════════════════════════════════════════════════════
# 8. Cross-Cutting Access Control Tests
# ═══════════════════════════════════════════════════════════════════════

class AccessControlTests(V1TestBase):

    def test_admin_can_publish(self):
        self.assertTrue(can_publish_match(self.admin))

    def test_official_cannot_publish(self):
        self.assertFalse(can_publish_match(self.official))

    def test_analyst_cannot_publish(self):
        self.assertFalse(can_publish_match(self.analyst))

    def test_analyst_can_view_live(self):
        self.assertTrue(can_view_live(self.analyst))

    def test_official_can_operate_live(self):
        self.assertTrue(can_operate_live(self.official))

    def test_analyst_cannot_operate_live(self):
        self.assertFalse(can_operate_live(self.analyst))

    def test_analyst_can_review_incidents(self):
        self.assertTrue(can_review_incidents(self.analyst))

    def test_official_can_review_incidents(self):
        self.assertTrue(can_review_incidents(self.official))

    def test_admin_can_manage_members(self):
        self.assertTrue(can_manage_members(self.admin))

    def test_official_cannot_manage_members(self):
        self.assertFalse(can_manage_members(self.official))

    def test_analyst_cannot_manage_members(self):
        self.assertFalse(can_manage_members(self.analyst))

    def test_cross_org_cannot_access_match(self):
        m = self._make_match()
        self.assertFalse(can_access_match(self.other_user, m))
