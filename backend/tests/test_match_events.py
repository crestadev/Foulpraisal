"""
Match Events System Tests — Validation, CRUD, public stats, public detail service.
Tests the unified match events system for both live and upload modes.
"""
import tempfile

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.accounts.models import User
from apps.organizations.models import Organization
from apps.roles_permissions.models import Role, UserRole
from apps.roles_permissions.role_constants import ORG_ADMIN, ANALYST, ALL_ROLES
from apps.matches.models import Match, Team, MatchEvent, MatchTeamAssignment
from apps.matches.services.match_event_service import (
    validate_event,
    create_event,
    update_event,
    hide_event,
    delete_event,
    list_match_events,
    list_confirmed_public_events,
    compute_public_stats,
    EventValidationError,
)
from apps.matches.services.public_match_detail_service import (
    assemble_public_match_detail,
    format_minute,
    format_public_event,
)


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
)
class MatchEventsTestBase(TestCase):
    """Shared fixtures for match events tests."""

    @classmethod
    def setUpTestData(cls):
        cls.org = Organization.objects.create(
            name="Test FC", slug="test-fc",
            is_active=True, access_status="active",
            verification_status="verified",
        )
        cls.roles = {}
        for role_name in ALL_ROLES:
            cls.roles[role_name], _ = Role.objects.get_or_create(
                name=role_name,
                defaults={"display_name": role_name.replace("_", " ").title()},
            )
        cls.admin = cls._make_user("admin", cls.org, role=ORG_ADMIN)
        cls.analyst = cls._make_user("analyst", cls.org, role=ANALYST)

        cls.team_a = Team.objects.create(
            name="Team A", organization=cls.org, created_by=cls.admin,
        )
        cls.team_b = Team.objects.create(
            name="Team B", organization=cls.org, created_by=cls.admin,
        )

    @classmethod
    def _make_user(cls, name, org, role=None):
        user = User.objects.create_user(
            username=name, email=f"{name}@test.com", password="pass1234",
            organization=org,
        )
        if role:
            UserRole.objects.create(user=user, role=cls.roles[role])
        return user

    def _make_match(self, source_type="upload", visibility="org_only"):
        match = Match.objects.create(
            title="Test Match",
            organization=self.org,
            uploaded_by=self.admin,
            status="uploaded",
            visibility=visibility,
            source_type=source_type,
        )
        MatchTeamAssignment.objects.create(
            match=match, team=self.team_a, slot=1,
        )
        MatchTeamAssignment.objects.create(
            match=match, team=self.team_b, slot=2,
        )
        return match


# ═══════════════════════════════════════════════════════════════════════
# 1. Event Validation Tests
# ═══════════════════════════════════════════════════════════════════════

class EventValidationTests(MatchEventsTestBase):

    def test_goal_requires_team(self):
        match = self._make_match()
        with self.assertRaises(EventValidationError) as ctx:
            validate_event(match, "goal", offset_seconds=100, team=None)
        self.assertIn("team", str(ctx.exception).lower())

    def test_yellow_card_requires_team(self):
        match = self._make_match()
        with self.assertRaises(EventValidationError):
            validate_event(match, "yellow_card", offset_seconds=100, team=None)

    def test_singleton_prevents_duplicate(self):
        match = self._make_match()
        MatchEvent.objects.create(
            match=match, event_type="half_time", offset_seconds=2700,
            status="confirmed", source="manual",
        )
        with self.assertRaises(EventValidationError) as ctx:
            validate_event(match, "half_time", offset_seconds=2750, team=None)
        self.assertIn("already", str(ctx.exception).lower())

    def test_singleton_allows_update_self(self):
        match = self._make_match()
        ev = MatchEvent.objects.create(
            match=match, event_type="half_time", offset_seconds=2700,
            status="confirmed", source="manual",
        )
        # Should NOT raise — we're "updating" the same event
        validate_event(
            match, "half_time", offset_seconds=2750,
            team=None, exclude_event_id=ev.id,
        )

    def test_marker_ordering_enforced(self):
        match = self._make_match()
        MatchEvent.objects.create(
            match=match, event_type="kickoff_first_half",
            offset_seconds=0, status="confirmed", source="manual",
        )
        # half_time BEFORE kickoff_first_half offset should fail
        # Actually half_time after kickoff_first_half is fine. Let's test:
        # kickoff_first_half at 0, half_time at less than 0? That's impossible (min 0)
        # Let's test: half_time at 100, then full_time at 50 (before half_time)
        MatchEvent.objects.create(
            match=match, event_type="half_time",
            offset_seconds=2700, status="confirmed", source="manual",
        )
        # full_time BEFORE half_time should fail
        with self.assertRaises(EventValidationError) as ctx:
            validate_event(match, "full_time", offset_seconds=2600, team=None)
        self.assertIn("must occur after", str(ctx.exception).lower())

    def test_goal_with_valid_team_passes(self):
        match = self._make_match()
        # Should not raise
        validate_event(match, "goal", offset_seconds=100, team=self.team_a)

    def test_note_no_team_required(self):
        match = self._make_match()
        # Should not raise
        validate_event(match, "note", offset_seconds=50, team=None)


# ═══════════════════════════════════════════════════════════════════════
# 2. Event CRUD Tests
# ═══════════════════════════════════════════════════════════════════════

class EventCRUDTests(MatchEventsTestBase):

    def test_create_event_basic(self):
        match = self._make_match()
        ev = create_event(
            match=match,
            event_type="goal",
            offset_seconds=120,
            source="upload_manual",
            team=self.team_a,
            primary_player_name="Player One",
            created_by=self.analyst,
        )
        self.assertEqual(ev.event_type, "goal")
        self.assertEqual(ev.offset_seconds, 120)
        self.assertEqual(ev.team, self.team_a)
        self.assertEqual(ev.primary_player_name, "Player One")
        self.assertEqual(ev.status, "confirmed")
        self.assertTrue(ev.is_public)
        self.assertEqual(ev.match_minute, 2)

    def test_create_draft_event(self):
        match = self._make_match()
        ev = create_event(
            match=match,
            event_type="goal",
            offset_seconds=300,
            source="upload_manual",
            team=self.team_b,
            status="draft",
            created_by=self.analyst,
        )
        self.assertEqual(ev.status, "draft")
        self.assertFalse(ev.is_public)

    def test_update_event(self):
        match = self._make_match()
        ev = create_event(
            match=match, event_type="goal", offset_seconds=120,
            source="upload_manual", team=self.team_a, created_by=self.analyst,
        )
        updated = update_event(ev, primary_player_name="Updated Player", offset_seconds=150)
        self.assertEqual(updated.primary_player_name, "Updated Player")
        self.assertEqual(updated.offset_seconds, 150)
        self.assertEqual(updated.match_minute, 2)  # 150/60 = 2

    def test_update_status_to_draft(self):
        match = self._make_match()
        ev = create_event(
            match=match, event_type="goal", offset_seconds=120,
            source="upload_manual", team=self.team_a, created_by=self.analyst,
        )
        updated = update_event(ev, status="draft")
        self.assertEqual(updated.status, "draft")
        self.assertFalse(updated.is_public)

    def test_hide_event(self):
        match = self._make_match()
        ev = create_event(
            match=match, event_type="goal", offset_seconds=120,
            source="upload_manual", team=self.team_a, created_by=self.analyst,
        )
        hidden = hide_event(ev)
        self.assertEqual(hidden.status, "hidden")
        self.assertFalse(hidden.is_public)

    def test_delete_event(self):
        match = self._make_match()
        ev = create_event(
            match=match, event_type="goal", offset_seconds=120,
            source="upload_manual", team=self.team_a, created_by=self.analyst,
        )
        ev_id = ev.id
        delete_event(ev)
        self.assertFalse(MatchEvent.objects.filter(id=ev_id).exists())


# ═══════════════════════════════════════════════════════════════════════
# 3. Event Query Tests
# ═══════════════════════════════════════════════════════════════════════

class EventQueryTests(MatchEventsTestBase):

    def test_list_events_excludes_hidden(self):
        match = self._make_match()
        create_event(match=match, event_type="goal", offset_seconds=120,
                     source="manual", team=self.team_a, created_by=self.analyst)
        ev2 = create_event(match=match, event_type="yellow_card", offset_seconds=200,
                           source="manual", team=self.team_b, created_by=self.analyst)
        hide_event(ev2)

        events = list_match_events(match)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0].event_type, "goal")

    def test_list_events_includes_hidden_when_requested(self):
        match = self._make_match()
        create_event(match=match, event_type="goal", offset_seconds=120,
                     source="manual", team=self.team_a, created_by=self.analyst)
        ev2 = create_event(match=match, event_type="yellow_card", offset_seconds=200,
                           source="manual", team=self.team_b, created_by=self.analyst)
        hide_event(ev2)

        events = list_match_events(match, include_hidden=True)
        self.assertEqual(len(events), 2)

    def test_confirmed_public_events_excludes_drafts_and_notes(self):
        match = self._make_match()
        create_event(match=match, event_type="goal", offset_seconds=120,
                     source="manual", team=self.team_a, created_by=self.analyst,
                     status="confirmed")
        create_event(match=match, event_type="yellow_card", offset_seconds=200,
                     source="manual", team=self.team_b, created_by=self.analyst,
                     status="draft")
        create_event(match=match, event_type="note", offset_seconds=300,
                     source="manual", created_by=self.analyst, status="confirmed")

        public_events = list_confirmed_public_events(match)
        self.assertEqual(len(public_events), 1)
        self.assertEqual(public_events[0].event_type, "goal")

    def test_events_ordered_by_offset(self):
        match = self._make_match()
        create_event(match=match, event_type="goal", offset_seconds=300,
                     source="manual", team=self.team_a, created_by=self.analyst)
        create_event(match=match, event_type="kickoff_first_half", offset_seconds=0,
                     source="manual", created_by=self.analyst)
        create_event(match=match, event_type="yellow_card", offset_seconds=100,
                     source="manual", team=self.team_b, created_by=self.analyst)

        events = list_match_events(match)
        offsets = [e.offset_seconds for e in events]
        self.assertEqual(offsets, sorted(offsets))


# ═══════════════════════════════════════════════════════════════════════
# 4. Public Stats Tests
# ═══════════════════════════════════════════════════════════════════════

class PublicStatsTests(MatchEventsTestBase):

    def test_compute_stats_from_events(self):
        match = self._make_match()
        # 2 goals for team A (home), 1 for team B (away)
        create_event(match=match, event_type="goal", offset_seconds=100,
                     source="manual", team=self.team_a, created_by=self.analyst)
        create_event(match=match, event_type="goal", offset_seconds=200,
                     source="manual", team=self.team_a, created_by=self.analyst)
        create_event(match=match, event_type="goal", offset_seconds=300,
                     source="manual", team=self.team_b, created_by=self.analyst)
        # 1 yellow card for team B
        create_event(match=match, event_type="yellow_card", offset_seconds=150,
                     source="manual", team=self.team_b, created_by=self.analyst)

        stats = compute_public_stats(match)
        self.assertEqual(stats["goals"]["home"], 2)
        self.assertEqual(stats["goals"]["away"], 1)
        self.assertEqual(stats["yellow_cards"]["home"], 0)
        self.assertEqual(stats["yellow_cards"]["away"], 1)
        self.assertEqual(stats["red_cards"]["home"], 0)
        self.assertEqual(stats["red_cards"]["away"], 0)

    def test_draft_events_excluded_from_stats(self):
        match = self._make_match()
        create_event(match=match, event_type="goal", offset_seconds=100,
                     source="manual", team=self.team_a, created_by=self.analyst,
                     status="confirmed")
        create_event(match=match, event_type="goal", offset_seconds=200,
                     source="manual", team=self.team_a, created_by=self.analyst,
                     status="draft")

        stats = compute_public_stats(match)
        self.assertEqual(stats["goals"]["home"], 1)

    def test_empty_match_returns_zero_stats(self):
        match = self._make_match()
        stats = compute_public_stats(match)
        self.assertEqual(stats["goals"]["home"], 0)
        self.assertEqual(stats["goals"]["away"], 0)


# ═══════════════════════════════════════════════════════════════════════
# 5. Public Match Detail Assembly Tests
# ═══════════════════════════════════════════════════════════════════════

class PublicMatchDetailTests(MatchEventsTestBase):

    def test_assemble_with_events(self):
        match = self._make_match(visibility="public")
        create_event(match=match, event_type="kickoff_first_half", offset_seconds=0,
                     source="manual", created_by=self.analyst)
        create_event(match=match, event_type="goal", offset_seconds=600,
                     source="manual", team=self.team_a,
                     primary_player_name="Scorer", created_by=self.analyst)
        create_event(match=match, event_type="half_time", offset_seconds=2700,
                     source="manual", created_by=self.analyst)

        result = assemble_public_match_detail(match)

        self.assertEqual(result["goals_home"], 1)
        self.assertEqual(result["goals_away"], 0)
        self.assertEqual(len(result["timeline"]), 3)
        self.assertEqual(result["timeline"][0]["event_type"], "kickoff_first_half")
        self.assertEqual(result["timeline"][1]["event_type"], "goal")
        self.assertIn("Scorer", result["timeline"][1]["label"])
        self.assertEqual(result["stats"]["goals"]["home"], 1)

    def test_assemble_empty_match(self):
        """No events → zeroed stats, empty timeline."""
        match = self._make_match(visibility="public")
        result = assemble_public_match_detail(match)

        self.assertEqual(result["goals_home"], 0)
        self.assertEqual(result["goals_away"], 0)
        self.assertEqual(len(result["timeline"]), 0)
        self.assertEqual(result["stats"]["goals"]["home"], 0)

    def test_assemble_teams(self):
        match = self._make_match(visibility="public")
        result = assemble_public_match_detail(match)

        self.assertEqual(result["home_team"]["name"], "Team A")
        self.assertEqual(result["away_team"]["name"], "Team B")

    def test_assemble_live_source(self):
        match = self._make_match(source_type="live", visibility="public")
        create_event(match=match, event_type="goal", offset_seconds=100,
                     source="live_manual", team=self.team_b, created_by=self.analyst)

        result = assemble_public_match_detail(match)
        self.assertEqual(result["source_type"], "live")
        self.assertEqual(result["goals_away"], 1)

    def test_format_minute_with_match_minute(self):
        ev = MatchEvent(match_minute=45, offset_seconds=2700)
        self.assertEqual(format_minute(ev), "45'")

    def test_format_minute_fallback_to_offset(self):
        ev = MatchEvent(match_minute=None, offset_seconds=2700)
        self.assertEqual(format_minute(ev), "45'")
