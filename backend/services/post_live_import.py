"""
Post-Live → Match import service.

Single entry point for persisting live session output into the linked
Match record so live-source matches become first-class matches.

The Match is the PERMANENT source of truth. LiveSession is operational
history only.  After import the Match owns:
  - final video reference
  - summary counts (goals, cards, subs, incidents)
  - imported MatchEvent timeline
  - imported MatchFoulIncident records
  - publication state
  - final record status
"""
import logging
import shutil
from pathlib import Path

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.analysis.models import MatchFoulIncident, PitchCalibration
from apps.live_mode.models import LiveSession, LiveMatchEvent, LiveIncident
from apps.matches.models import Match, MatchTeamAssignment, MatchEvent

logger = logging.getLogger(__name__)


class ImportError(Exception):
    """Raised when import preconditions are not met."""


def import_post_live_to_match(match_id, user):
    """
    Validate, import video, aggregate live stats, and sync foul incidents
    into the Match record.

    Returns the refreshed Match instance.

    Raises ImportError for any validation failure.
    """
    # ── 1. Resolve match ─────────────────────────────────────────
    try:
        match = Match.objects.get(pk=match_id)
    except Match.DoesNotExist:
        raise ImportError("Match not found.")

    # Org ownership check
    user_org = getattr(user, "organization", None)
    if user_org and match.organization_id and match.organization_id != user_org.pk:
        raise ImportError("Permission denied.")

    if match.source_type != "live":
        raise ImportError("Match is not a live-source match.")

    # ── 1b. Concurrency guard ────────────────────────────────────
    if match.live_import_status == "syncing":
        raise ImportError("A sync is already in progress. Please wait.")

    # ── 2. Resolve linked live session ───────────────────────────
    session = _resolve_session(match)
    if not session:
        raise ImportError("No linked live session found.")

    if session.status not in ("stopped", "failed"):
        raise ImportError("Live session is still running. Stop it first.")

    # ── 3. Mark syncing (atomic CAS to avoid races) ──────────────
    updated = Match.objects.filter(
        pk=match.pk
    ).exclude(
        live_import_status="syncing"
    ).update(
        live_import_status="syncing",
        live_import_started_at=timezone.now(),
        live_import_error="",
    )
    if not updated:
        raise ImportError("A sync is already in progress. Please wait.")
    match.refresh_from_db()

    try:
        # ── 4. Import video ──────────────────────────────────────
        _import_video(match, session)

        # ── 5. Import live events into MatchEvent timeline ───────
        events_imported = _import_events(match, session)

        # ── 6. Aggregate event stats ─────────────────────────────
        _aggregate_stats(match, session)

        # ── 7. Sync foul incidents ───────────────────────────────
        synced = _sync_foul_incidents(match, session)

        # ── 8. Finalize ──────────────────────────────────────────
        match.imported_from_live_at = timezone.now()
        if match.status == "live":
            from apps.matches.services.match_lifecycle_service import transition_status
            transition_status(match, Match.Status.COMPLETED, save=False)
        match.live_import_status = "completed"
        match.live_import_finished_at = timezone.now()
        match.save()

    except Exception as exc:
        # Roll back status on failure
        Match.objects.filter(pk=match.pk).update(
            live_import_status="failed",
            live_import_finished_at=timezone.now(),
            live_import_error=str(exc)[:500],
        )
        logger.exception("Live import failed for match #%d", match.pk)
        raise ImportError(f"Import failed: {exc}") from exc

    match.refresh_from_db()
    logger.info(
        "Imported live session #%d into match #%d (video=%s, events=%d, incidents_synced=%d)",
        session.pk, match.pk, bool(match.video and match.video.name),
        events_imported, synced,
    )
    return match


# ── Internal helpers ─────────────────────────────────────────────────


def _resolve_session(match):
    """Find the linked LiveSession (check both FK directions)."""
    if match.live_session_id:
        return match.live_session
    return getattr(match, "live_session_obj", None)


def _import_video(match, session):
    """Copy the full recording into the match video slot."""
    if not session.full_recording_file or not session.full_recording_file.name:
        # No recording — leave match.video as-is (may already have one from
        # a previous import).
        return

    src = Path(settings.MEDIA_ROOT) / session.full_recording_file.name
    if not src.is_file():
        logger.warning("Recording file not found on disk: %s", src)
        return

    # Determine destination under match_videos/<match_id>/
    ext = src.suffix or ".webm"
    dest_rel = f"match_videos/{match.pk}/live_recording{ext}"
    dest_abs = Path(settings.MEDIA_ROOT) / dest_rel
    dest_abs.parent.mkdir(parents=True, exist_ok=True)

    shutil.copy2(str(src), str(dest_abs))
    match.video.name = dest_rel
    logger.info("Copied recording → %s", dest_rel)

    # ── Invalidate stale calibration data ────────────────────────
    # The video has changed, so any existing calibration (mapped to the
    # old video frame) is no longer valid.  Delete it so the user doesn't
    # see points from a different ground / camera angle.
    try:
        PitchCalibration.objects.filter(match=match).delete()
        logger.info("Cleared stale PitchCalibration for match #%d", match.pk)
    except Exception:
        logger.warning("Could not clear old calibration for match #%d", match.pk, exc_info=True)

    # Remove cached calibration frames extracted from the old video.
    cached_frames_dir = Path(settings.MEDIA_ROOT) / "calibration_frames" / str(match.pk)
    if cached_frames_dir.is_dir():
        shutil.rmtree(str(cached_frames_dir), ignore_errors=True)
        logger.info("Removed cached calibration frames: %s", cached_frames_dir)


# ── Mapping from LiveMatchEvent types to MatchEvent types ────────────
# MatchEvent supports: goal, yellow_card, red_card, substitution,
#   kick_off, half_time, full_time, foul_review, note
# LiveMatchEvent also has: penalty, corner, free_kick, offside, injury,
#   var_check, resume_play — these map to "note" with context in the note.

_LIVE_TO_MATCH_EVENT_TYPE = {
    "goal": "goal",
    "yellow_card": "yellow_card",
    "red_card": "red_card",
    "substitution": "substitution",
    "kick_off": "kick_off",
    "half_time": "half_time",
    "full_time": "full_time",
    # Live-specific → note
    "penalty": "note",
    "corner": "note",
    "free_kick": "note",
    "offside": "note",
    "injury": "note",
    "var_check": "note",
    "resume_play": "note",
}


def _import_events(match, session):
    """
    Idempotent import of LiveMatchEvent records into MatchEvent.

    Uses update_or_create keyed on (match, live_event) to prevent duplicates
    on re-sync. Maps live-specific event types to the standard MatchEvent
    types; live-only types become "note" with original type in the note.
    """
    live_events = LiveMatchEvent.objects.filter(live_session=session).select_related("team")

    imported = 0
    for le in live_events:
        event_type = _LIVE_TO_MATCH_EVENT_TYPE.get(le.event_type, "note")

        # Build note for unmapped types
        note = le.note or ""
        if event_type == "note" and le.event_type != "note":
            prefix = le.get_event_type_display()
            note = f"[{prefix}] {note}".strip() if note else prefix

        # Determine if this event should be public
        # Phase markers and standard events are public; internal notes may not be
        is_public = event_type != "note" or le.event_type in ("penalty", "corner", "injury")

        defaults = {
            "event_type": event_type,
            "event_timestamp": le.event_timestamp,
            "offset_seconds": le.offset_seconds,
            "team": le.team,
            "primary_player_name": le.primary_player_name,
            "secondary_player_name": le.secondary_player_name,
            "note": note,
            "source": MatchEvent.Source.LIVE,
            "is_public": is_public,
            "created_by": le.created_by,
        }

        MatchEvent.objects.update_or_create(
            match=match,
            live_event=le,
            defaults=defaults,
        )
        imported += 1

    logger.info("Imported %d live events into MatchEvent for match #%d", imported, match.pk)
    return imported


def _aggregate_stats(match, session):
    """Aggregate event and incident counts into the Match summary fields."""
    events = LiveMatchEvent.objects.filter(live_session=session)

    # Determine which Team id is home / away
    home_team_id = session.home_team_id
    away_team_id = session.away_team_id

    def _count(event_type, team_id):
        if team_id:
            return events.filter(event_type=event_type, team_id=team_id).count()
        return 0

    match.goals_home = _count("goal", home_team_id)
    match.goals_away = _count("goal", away_team_id)
    match.yellow_cards_home = _count("yellow_card", home_team_id)
    match.yellow_cards_away = _count("yellow_card", away_team_id)
    match.red_cards_home = _count("red_card", home_team_id)
    match.red_cards_away = _count("red_card", away_team_id)
    match.substitutions_home = _count("substitution", home_team_id)
    match.substitutions_away = _count("substitution", away_team_id)

    # Incident / foul review counts
    incidents = LiveIncident.objects.filter(live_session=session)
    match.foul_reviewed_count = incidents.filter(final_decision="foul").count()
    match.no_foul_count = incidents.filter(final_decision="no_foul").count()
    match.pending_incident_count = incidents.filter(final_decision="pending").count()


def _sync_foul_incidents(match, session):
    """
    Idempotent sync of LiveIncident records into MatchFoulIncident.

    Rules:
    - Import incidents with status in (ready_for_review, reviewed, dismissed)
    - Skip broken/failed/still-processing incidents
    - Use update_or_create keyed on (match, source_live_incident) to avoid dupes
    - On re-sync, update changed decisions/notes/AI data
    """
    IMPORTABLE_STATUSES = {"ready_for_review", "reviewed", "dismissed"}

    live_incidents = LiveIncident.objects.filter(
        live_session=session,
        status__in=IMPORTABLE_STATUSES,
    )

    synced = 0
    for li in live_incidents:
        # Map LiveIncident.Decision → MatchFoulIncident.Decision
        decision_map = {
            "foul": MatchFoulIncident.Decision.FOUL,
            "no_foul": MatchFoulIncident.Decision.NO_FOUL,
            "dismissed": MatchFoulIncident.Decision.DISMISSED,
            "pending": MatchFoulIncident.Decision.PENDING,
        }
        review_decision = decision_map.get(li.final_decision, MatchFoulIncident.Decision.PENDING)

        # Determine source_type
        if li.trim_start_offset is not None or li.trim_end_offset is not None:
            source_type = MatchFoulIncident.Source.TRIM_REVIEW
        else:
            source_type = MatchFoulIncident.Source.LIVE_IMPORT

        defaults = {
            "source_type": source_type,
            "offset_seconds": li.offset_seconds,
            "incident_timestamp": li.incident_timestamp,
            "clip_file": li.clip_file.name if li.clip_file else "",
            "clip_duration_seconds": li.actual_clip_duration_seconds,
            "trim_start_offset": li.trim_start_offset,
            "trim_end_offset": li.trim_end_offset,
            "ai_score": li.ai_score,
            "ai_label": li.ai_label,
            "ai_anchor_seconds": li.ai_anchor_seconds,
            "ai_explanation_type": li.ai_explanation_type,
            "ai_metadata": li.ai_metadata or {},
            "review_decision": review_decision,
            "review_note": li.review_note,
            "trigger_type": li.trigger_type,
            "synced_at": timezone.now(),
        }

        MatchFoulIncident.objects.update_or_create(
            match=match,
            source_live_incident=li,
            defaults=defaults,
        )
        synced += 1

    logger.info("Synced %d foul incidents for match #%d", synced, match.pk)
    return synced
