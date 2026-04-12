"""
Live Mode API views.
"""
import logging

from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import LiveSession, LiveIncident, LiveMatchEvent
from .permissions import CanAccessLiveMode, CanOperateLiveSession
from .serializers import (
    LiveSessionSerializer,
    LiveSessionCreateSerializer,
    LiveIncidentSerializer,
    ManualTriggerSerializer,
    IncidentReviewSerializer,
    TrimReviewAnalyzeSerializer,
    TrimReviewSaveSerializer,
    LiveMatchSetupSerializer,
    LiveMatchEventSerializer,
    LiveMatchEventCreateSerializer,
)
from .services.session_service import create_session, start_session, stop_session
from .services.incident_service import create_incident, start_incident_processing, process_session_incidents
from .services.review_service import review_incident
from .services.source_service import get_all_source_types, get_source_capabilities
from .services.trim_review_service import (
    prepare_context,
    analyze_trim,
    save_trim_as_incident,
    cleanup_temp_trim_files,
)
from .services.storage_service import (
    delete_incident as svc_delete_incident,
    delete_session as svc_delete_session,
)
from apps.roles_permissions.permission_service import is_referee, is_system_owner, is_org_admin, is_competition_manager
from services.audit import log_action
from .utils.constants import (
    PRE_TRIGGER_SECONDS, POST_TRIGGER_SECONDS, MIN_BUFFER_SECONDS,
    TRIM_MIN_SECONDS, TRIM_DEFAULT_SECONDS, TRIM_MAX_SECONDS, TRIM_CONTEXT_SECONDS,
)

logger = logging.getLogger(__name__)


def _get_session_for_user(user, session_id):
    """Return a session scoped to the user's org (and own sessions for referees)."""
    org = getattr(user, "organization", None)
    if not org:
        return None
    qs = LiveSession.objects.filter(pk=session_id, organization=org)
    # Referees can only access their own sessions (unless admin/CM)
    if is_referee(user) and not is_system_owner(user) and not is_org_admin(user) and not is_competition_manager(user):
        qs = qs.filter(created_by=user)
    return qs.first()


class LiveConfigView(APIView):
    """Return live mode client config (trigger window, source types, etc.)."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request):
        return Response({
            "pre_trigger_seconds": PRE_TRIGGER_SECONDS,
            "post_trigger_seconds": POST_TRIGGER_SECONDS,
            "min_buffer_seconds": MIN_BUFFER_SECONDS,
            "trim_min_seconds": TRIM_MIN_SECONDS,
            "trim_default_seconds": TRIM_DEFAULT_SECONDS,
            "trim_max_seconds": TRIM_MAX_SECONDS,
            "trim_context_seconds": TRIM_CONTEXT_SECONDS,
            "source_types": get_all_source_types(),
        })


class SessionListCreateView(APIView):
    """
    GET  /api/live/sessions/        — list sessions for the user's org.
    POST /api/live/sessions/        — create a new live session.
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), CanOperateLiveSession()]
        return [IsAuthenticated(), CanAccessLiveMode()]

    def get(self, request):
        org = getattr(request.user, "organization", None)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        qs = LiveSession.objects.filter(organization=org)
        # Referees only see their own sessions
        if is_referee(request.user) and not is_system_owner(request.user) and not is_org_admin(request.user) and not is_competition_manager(request.user):
            qs = qs.filter(created_by=request.user)
        return Response(
            LiveSessionSerializer(qs, many=True, context={"request": request}).data
        )

    def post(self, request):
        ser = LiveSessionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        session, err = create_session(
            organization=request.user.organization,
            user=request.user,
            source_type=ser.validated_data["source_type"],
            source_label=ser.validated_data.get("source_label", ""),
            name=ser.validated_data.get("name", ""),
            source_config=ser.validated_data.get("source_config", {}),
            visibility=ser.validated_data.get("visibility", "private"),
        )
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class SessionDetailView(APIView):
    """GET /api/live/sessions/{id}/ — session detail."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class SessionTeamSetupView(APIView):
    """
    POST /api/live/sessions/{id}/team-setup/
    Assign home and away teams to a session before starting.
    Accepts existing team IDs or inline new-team creation.
    """
    permission_classes = [IsAuthenticated, CanOperateLiveSession]
    parser_classes = [JSONParser]

    def post(self, request, session_id):
        from apps.matches.models import Team

        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        if session.status != LiveSession.Status.CREATED:
            return Response(
                {"detail": "Teams can only be set before the session starts."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ser = LiveMatchSetupSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        org = request.user.organization

        # ── Resolve home team ────────────────────────────────────
        home_team = self._resolve_team(
            org, request.user,
            ser.validated_data.get("home_team_id"),
            ser.validated_data.get("home_team_new"),
            "Home",
        )
        if isinstance(home_team, Response):
            return home_team

        # ── Resolve away team ────────────────────────────────────
        away_team = self._resolve_team(
            org, request.user,
            ser.validated_data.get("away_team_id"),
            ser.validated_data.get("away_team_new"),
            "Away",
        )
        if isinstance(away_team, Response):
            return away_team

        # ── Same-team check ──────────────────────────────────────
        if home_team.pk == away_team.pk:
            return Response(
                {"detail": "Home and away teams must be different."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── Persist ──────────────────────────────────────────────
        session.home_team = home_team
        session.away_team = away_team
        # Auto-generate session name from team names if not set
        if not session.name:
            session.name = f"{home_team.name} vs {away_team.name}"
        session.save(update_fields=["home_team", "away_team", "name", "updated_at"])

        logger.info(
            "Session %s team setup: home=%s, away=%s",
            session.pk, home_team.pk, away_team.pk,
        )
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )

    @staticmethod
    def _resolve_team(org, user, team_id, new_data, label):
        """Return a Team instance or a Response (error)."""
        from apps.matches.models import Team

        if team_id is not None:
            try:
                return Team.objects.get(pk=team_id, organization=org)
            except Team.DoesNotExist:
                return Response(
                    {"detail": f"{label} team not found in your organization."},
                    status=status.HTTP_404_NOT_FOUND,
                )
        # Inline creation
        team = Team.objects.create(
            name=new_data["name"],
            short_name=new_data["short_name"],
            color=new_data.get("color", "#3b82f6"),
            organization=org,
            created_by=user,
        )
        return team


class SessionStartView(APIView):
    """POST /api/live/sessions/{id}/start/ — start a session.
    Accepts optional source_type + source_config to set/override before starting.
    """
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        # Gate: both teams must be assigned before starting
        if not session.home_team_id or not session.away_team_id:
            return Response(
                {"detail": "Both home and away teams must be set before starting a session."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Allow setting source type & config at start time
        source_type = request.data.get("source_type")
        source_config = request.data.get("source_config")
        if source_type:
            valid_types = [c[0] for c in LiveSession.SourceType.choices]
            if source_type not in valid_types:
                return Response({"detail": f"Invalid source_type: {source_type}"}, status=status.HTTP_400_BAD_REQUEST)
            session.source_type = source_type
            if source_config and isinstance(source_config, dict):
                from .services.source_service import validate_source_config
                normalized, cfg_err = validate_source_config(source_type, source_config)
                if cfg_err:
                    return Response({"detail": cfg_err}, status=status.HTTP_400_BAD_REQUEST)
                session.source_config = normalized
            session.save(update_fields=["source_type", "source_config", "updated_at"])

        session, err = start_session(session)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        # ── Auto-create OR reuse parent Match record ─────────────
        if not session.match_id:
            from apps.matches.models import Match, MatchTeamAssignment

            # Check if caller provided an existing match to attach to
            link_match_id = request.data.get("match_id")
            if link_match_id:
                try:
                    existing = Match.objects.get(
                        pk=link_match_id,
                        organization=session.organization,
                        status__in=[Match.Status.DRAFT, Match.Status.SCHEDULED],
                    )
                    # Prevent double-linking: match must not already have a live session
                    if existing.live_session_id:
                        return Response(
                            {"detail": "This match is already linked to another live session."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    from apps.matches.services.match_lifecycle_service import transition_status
                    transition_status(existing, Match.Status.LIVE, save=False)
                    existing.source_type = Match.SourceType.LIVE
                    existing.live_session = session
                    existing.uploaded_by = existing.uploaded_by or request.user
                    existing.team_1_name = session.home_team.name if session.home_team else existing.team_1_name
                    existing.team_2_name = session.away_team.name if session.away_team else existing.team_2_name
                    existing.visibility = (
                        Match.Visibility.PUBLIC
                        if session.visibility == LiveSession.Visibility.PUBLIC
                        else Match.Visibility.ORG_ONLY
                    )
                    existing.was_live_public = session.visibility == LiveSession.Visibility.PUBLIC
                    existing.save()
                    # Ensure team assignments exist
                    if session.home_team and not existing.team_assignments.filter(slot=1).exists():
                        MatchTeamAssignment.objects.create(match=existing, team=session.home_team, slot=1)
                    if session.away_team and not existing.team_assignments.filter(slot=2).exists():
                        MatchTeamAssignment.objects.create(match=existing, team=session.away_team, slot=2)
                    session.match = existing
                    session.save(update_fields=["match", "updated_at"])
                    logger.info("Linked LiveSession %s to existing Match %s", session.pk, existing.pk)
                except Match.DoesNotExist:
                    return Response(
                        {"detail": "Match not found or not in draft/scheduled state."},
                        status=status.HTTP_404_NOT_FOUND,
                    )
            else:
                # Auto-create a new match
                title = session.name or (
                    f"{session.home_team.name} vs {session.away_team.name}"
                    if session.home_team and session.away_team else "Live Match"
                )
                match = Match.objects.create(
                    title=title,
                    source_type=Match.SourceType.LIVE,
                    status=Match.Status.LIVE,
                    live_session=session,
                    uploaded_by=request.user,
                    organization=session.organization,
                    team_1_name=session.home_team.name if session.home_team else "",
                    team_2_name=session.away_team.name if session.away_team else "",
                    # Public session → match visible on public live feed while running
                    visibility=(
                        Match.Visibility.PUBLIC
                        if session.visibility == LiveSession.Visibility.PUBLIC
                        else Match.Visibility.ORG_ONLY
                    ),
                    was_live_public=session.visibility == LiveSession.Visibility.PUBLIC,
                )
                if session.home_team:
                    MatchTeamAssignment.objects.create(match=match, team=session.home_team, slot=1)
                if session.away_team:
                    MatchTeamAssignment.objects.create(match=match, team=session.away_team, slot=2)
                session.match = match
                session.save(update_fields=["match", "updated_at"])
                logger.info("Auto-created Match %s for LiveSession %s", match.pk, session.pk)

        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class SessionStopView(APIView):
    """POST /api/live/sessions/{id}/stop/ — stop a session."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        # Accept the full recording upload
        full_recording = request.FILES.get("full_recording")
        if full_recording:
            from .utils.media_paths import full_recording_upload_path
            from .utils.ffmpeg_utils import probe_duration
            from pathlib import Path
            from django.conf import settings

            rel_path = full_recording_upload_path(session.pk)
            abs_path = Path(settings.MEDIA_ROOT) / rel_path
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            with open(abs_path, "wb") as f:
                for chunk in full_recording.chunks():
                    f.write(chunk)
            session.full_recording_file.name = rel_path
            duration = probe_duration(str(abs_path))
            if duration:
                session.full_recording_duration_seconds = duration
            session.save(update_fields=[
                "full_recording_file", "full_recording_duration_seconds", "updated_at",
            ])

        session, err = stop_session(session)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        # ── Update parent Match status ───────────────────────────
        if session.match_id:
            from apps.matches.models import Match
            from apps.matches.services.match_lifecycle_service import transition_status
            try:
                session.match.refresh_from_db()
                transition_status(session.match, Match.Status.COMPLETED)
            except ValueError:
                pass  # match may already be completed

        # Process all pending incidents from full recording
        if session.full_recording_file:
            process_session_incidents(session)

        # Auto-import live data (video, events, incidents) to linked match
        if session.match_id:
            try:
                from services.post_live_import import import_post_live_to_match
                import_post_live_to_match(session.match_id, request.user)
                logger.info("Auto-imported live session %s to match %s", session.pk, session.match_id)
            except Exception as exc:
                logger.warning("Auto-import failed for session %s: %s", session.pk, exc)

        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class SessionDeleteView(APIView):
    """DELETE /api/live/sessions/{id}/ — permanently delete session and all media."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def delete(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        # Only org_admin or competition_manager can delete sessions (no creator authority)
        from apps.roles_permissions.permission_service import is_org_admin, is_competition_manager
        if not is_org_admin(request.user) and not is_competition_manager(request.user) and not is_system_owner(request.user):
            return Response(
                {"detail": "Only admins and competition managers can delete sessions."},
                status=status.HTTP_403_FORBIDDEN,
            )

        session_info = {"id": session.pk, "label": str(session)}
        # Delete the parent match record first (if any)
        if session.match_id:
            parent_match = session.match
            session.match = None
            session.save(update_fields=["match"])
            parent_match.delete()
        svc_delete_session(session)
        log_action(
            action="session_delete",
            actor=request.user,
            target_type="LiveSession",
            target_id=session_info["id"],
            target_label=session_info["label"],
            organization=getattr(request.user, "organization", None),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class SessionIncidentsView(APIView):
    """GET /api/live/sessions/{id}/incidents/ — list incidents."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        incidents = session.incidents.all()
        return Response(
            LiveIncidentSerializer(incidents, many=True, context={"request": request}).data
        )


class ManualTriggerView(APIView):
    """POST /api/live/sessions/{id}/manual-trigger/ — flag an incident."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        logger.info(
            "ManualTrigger: user=%s org=%s session_id=%s payload=%s",
            request.user.pk, getattr(request.user.organization, "pk", None),
            session_id, request.data,
        )
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        logger.info("ManualTrigger: session %s status=%s", session_id, session.status)

        ser = ManualTriggerSerializer(data=request.data)
        if not ser.is_valid():
            logger.warning("ManualTrigger: validation errors=%s", ser.errors)
            return Response(ser.errors, status=status.HTTP_400_BAD_REQUEST)

        incident, err = create_incident(
            session,
            offset_seconds=ser.validated_data.get("offset_seconds"),
            trigger_reason=ser.validated_data.get("trigger_reason", ""),
        )
        if err:
            logger.warning("ManualTrigger: create_incident error=%s", err)
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        logger.info("ManualTrigger: created incident %s", incident.pk)
        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class IncidentDetailView(APIView):
    """GET /api/live/incidents/{id}/ — incident detail with progress."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data
        )


class IncidentUploadSnapshotView(APIView):
    """POST /api/live/incidents/{id}/upload-snapshot/ — upload recording snapshot for clip extraction."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

        snapshot_file = request.FILES.get("recording_snapshot")
        if not snapshot_file:
            return Response(
                {"detail": "No recording_snapshot file provided."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate the upload
        from .utils.validators import validate_webm_upload
        try:
            validate_webm_upload(snapshot_file)
        except Exception as e:
            return Response(
                {"detail": str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Save snapshot to disk
        from .utils.media_paths import incident_media_dir
        media_dir = incident_media_dir(incident.live_session_id, incident.pk)
        media_dir.mkdir(parents=True, exist_ok=True)
        snapshot_path = media_dir / "recording_snapshot.webm"
        with open(snapshot_path, "wb") as f:
            for chunk in snapshot_file.chunks():
                f.write(chunk)

        # Launch clip extraction from the snapshot
        start_incident_processing(incident, str(snapshot_path))

        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data,
            status=status.HTTP_202_ACCEPTED,
        )


class IncidentReviewView(APIView):
    """POST /api/live/incidents/{id}/review/ — submit review decision."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = IncidentReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        old_decision = incident.final_decision

        incident, err = review_incident(
            incident,
            decision=ser.validated_data["decision"],
            review_note=ser.validated_data.get("review_note", ""),
        )
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        log_action(
            action="foul_decision_change",
            actor=request.user,
            target=incident,
            old_state={"decision": old_decision},
            new_state={"decision": incident.final_decision},
        )
        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data
        )


class IncidentDeleteView(APIView):
    """DELETE /api/live/incidents/{id}/ — permanently delete incident."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def delete(self, request, incident_id):
        org = getattr(request.user, "organization", None)
        incident = LiveIncident.objects.filter(
            pk=incident_id, live_session__organization=org
        ).first()
        if not incident:
            return Response({"detail": "Incident not found."}, status=status.HTTP_404_NOT_FOUND)
        incident_info = {"id": incident.pk, "label": str(incident)}
        svc_delete_incident(incident)
        log_action(
            action="incident_delete",
            actor=request.user,
            target_type="LiveIncident",
            target_id=incident_info["id"],
            target_label=incident_info["label"],
            organization=org,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


# ── Trim Review endpoints ──────────────────────────────────────────────


class TrimReviewContextView(APIView):
    """GET /api/live/sessions/{id}/trim-review/context/?anchor_offset=84 — compute context window."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        anchor_offset = request.query_params.get("anchor_offset")
        if anchor_offset is not None:
            try:
                anchor_offset = float(anchor_offset)
            except (ValueError, TypeError):
                anchor_offset = None

        context_info, err = prepare_context(session, anchor_offset=anchor_offset)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        return Response(context_info)


class TrimReviewAnalyzeView(APIView):
    """POST /api/live/sessions/{id}/trim-review/analyze/ — extract subclip and run AI."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = TrimReviewAnalyzeSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        trim_start = ser.validated_data["trim_start"]
        trim_end = ser.validated_data["trim_end"]
        context_start = ser.validated_data.get("context_start", 0)

        # Determine the recording source
        recording_snapshot = request.FILES.get("recording_snapshot")
        if recording_snapshot:
            # Live mode: save snapshot temporarily
            from .utils.media_paths import trim_review_media_dir
            temp_dir = trim_review_media_dir(session.pk)
            temp_dir.mkdir(parents=True, exist_ok=True)
            snapshot_path = temp_dir / "context_snapshot.webm"
            with open(snapshot_path, "wb") as f:
                for chunk in recording_snapshot.chunks():
                    f.write(chunk)
            recording_path = str(snapshot_path)
            # For live snapshots, context_start is always 0 since the snapshot
            # IS the context clip (frontend already sliced it)
            context_start = 0
        elif session.full_recording_file:
            # Post-live: use the full recording
            from pathlib import Path
            recording_path = str(
                Path(settings.MEDIA_ROOT) / str(session.full_recording_file)
            )
        else:
            return Response(
                {"detail": "No recording available. Upload a recording snapshot or stop the session first."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result, err = analyze_trim(session, recording_path, trim_start, trim_end,
                                   context_start=context_start)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        return Response(result)


class TrimReviewSaveView(APIView):
    """POST /api/live/sessions/{id}/trim-review/save/ — save trim result as incident."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = TrimReviewSaveSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        incident, err = save_trim_as_incident(
            session=session,
            trim_start=ser.validated_data["trim_start"],
            trim_end=ser.validated_data["trim_end"],
            context_start=ser.validated_data.get("context_start", 0),
            temp_clip_path=ser.validated_data["temp_clip_path"],
            ai_score=ser.validated_data.get("ai_score"),
            ai_label=ser.validated_data.get("ai_label", ""),
            ai_metadata=ser.validated_data.get("ai_metadata", {}),
            trigger_reason=ser.validated_data.get("trigger_reason", ""),
        )
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            LiveIncidentSerializer(incident, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class TrimReviewCleanupView(APIView):
    """POST /api/live/sessions/{id}/trim-review/cleanup/ — remove temp trim files."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        cleanup_temp_trim_files(session.pk)
        return Response({"detail": "Cleanup complete."})


# ── Source status + RTSP endpoints ─────────────────────────────────────


class SessionHeartbeatView(APIView):
    """POST /api/live/sessions/{id}/heartbeat/ — operator heartbeat.
    Updates last_heartbeat_at and optionally last_segment_at.
    Transitions status to stream_ready once first heartbeat arrives while running.
    """
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        from django.utils import timezone

        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        if session.status not in (LiveSession.Status.RUNNING, LiveSession.Status.STREAM_READY):
            return Response(
                {"detail": "Session is not running."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        update_fields = ["last_heartbeat_at", "updated_at"]
        session.last_heartbeat_at = now

        # If the client reports a segment was uploaded, update segment timestamp
        if request.data.get("has_segment"):
            session.last_segment_at = now
            update_fields.append("last_segment_at")

        # Transition: running → stream_ready on first heartbeat
        if session.status == LiveSession.Status.RUNNING:
            session.status = LiveSession.Status.STREAM_READY
            update_fields.append("status")

        session.save(update_fields=update_fields)
        return Response({"status": session.status, "last_heartbeat_at": session.last_heartbeat_at})


class SessionPreviewFrameView(APIView):
    """
    POST /api/live/sessions/{id}/preview-frame/ — upload a JPEG preview frame (operator).
    GET  /api/live/sessions/{id}/preview-frame/ — get latest preview frame URL (viewer).
    """
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), CanOperateLiveSession()]
        return [IsAuthenticated(), CanAccessLiveMode()]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        frame = request.FILES.get("frame")
        if not frame:
            return Response({"detail": "No frame file provided."}, status=status.HTTP_400_BAD_REQUEST)

        # Validate size (max 500KB) and content type
        if frame.size > 512_000:
            return Response({"detail": "Frame too large (max 500KB)."}, status=status.HTTP_400_BAD_REQUEST)
        if frame.content_type not in ("image/jpeg", "image/png", "image/webp"):
            return Response({"detail": "Invalid image type."}, status=status.HTTP_400_BAD_REQUEST)

        from .utils.media_paths import preview_frame_path
        from pathlib import Path
        from django.conf import settings

        rel_path = preview_frame_path(session.pk)
        abs_path = Path(settings.MEDIA_ROOT) / rel_path
        abs_path.parent.mkdir(parents=True, exist_ok=True)
        with open(abs_path, "wb") as f:
            for chunk in frame.chunks():
                f.write(chunk)

        url = request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_path}")
        return Response({"preview_frame_url": url})

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        from .utils.media_paths import preview_frame_path
        from pathlib import Path
        from django.conf import settings

        rel_path = preview_frame_path(session.pk)
        abs_path = Path(settings.MEDIA_ROOT) / rel_path
        if abs_path.exists():
            url = request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_path}")
            return Response({"preview_frame_url": url})
        return Response({"preview_frame_url": None})


class SessionPreviewSegmentView(APIView):
    """
    POST /api/live/sessions/{id}/preview-segment/ — upload a WebM video segment (operator).
    GET  /api/live/sessions/{id}/preview-segment/ — get latest segment URL + timestamp (viewer).
    """
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), CanOperateLiveSession()]
        return [IsAuthenticated(), CanAccessLiveMode()]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        segment = request.FILES.get("segment")
        if not segment:
            return Response({"detail": "No segment file provided."}, status=status.HTTP_400_BAD_REQUEST)

        # Max 5MB per segment
        if segment.size > 5_242_880:
            return Response({"detail": "Segment too large (max 5MB)."}, status=status.HTTP_400_BAD_REQUEST)

        from .utils.media_paths import preview_segment_path
        from pathlib import Path
        from django.conf import settings
        from django.utils import timezone

        rel_path = preview_segment_path(session.pk)
        abs_path = Path(settings.MEDIA_ROOT) / rel_path
        abs_path.parent.mkdir(parents=True, exist_ok=True)
        with open(abs_path, "wb") as f:
            for chunk in segment.chunks():
                f.write(chunk)

        now = timezone.now()
        url = request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_path}")
        return Response({"segment_url": url, "segment_ts": now.isoformat()})

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        from .utils.media_paths import preview_segment_path
        from pathlib import Path
        from django.conf import settings
        import os

        rel_path = preview_segment_path(session.pk)
        abs_path = Path(settings.MEDIA_ROOT) / rel_path
        if abs_path.exists():
            url = request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_path}")
            mtime = os.path.getmtime(abs_path)
            return Response({"segment_url": url, "segment_ts": mtime})
        return Response({"segment_url": None, "segment_ts": None})


class SourceStatusView(APIView):
    """GET /api/live/sessions/{id}/source-status/ — get live source status."""
    permission_classes = [IsAuthenticated, CanAccessLiveMode]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        response_data = {
            "source_type": session.source_type,
            "source_status": session.source_status,
            "source_status_message": session.source_status_message,
            "capabilities": get_source_capabilities(session.source_type),
        }

        # For RTSP sources, include ingestion info
        if session.source_type == "rtsp":
            from .services.rtsp_service import get_rtsp_status
            response_data["rtsp_status"] = get_rtsp_status(session.pk)

        return Response(response_data)


class RTSPTestConnectionView(APIView):
    """POST /api/live/rtsp/test/ — test an RTSP URL connection."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request):
        rtsp_url = request.data.get("rtsp_url", "").strip()
        if not rtsp_url:
            return Response(
                {"detail": "rtsp_url is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from .services.rtsp_service import test_rtsp_connection
        success, info, error = test_rtsp_connection(rtsp_url)

        if success:
            return Response({
                "success": True,
                "stream_info": info,
            })
        return Response({
            "success": False,
            "error": error,
        }, status=status.HTTP_400_BAD_REQUEST)


# ─── Match Events (Timeline) ────────────────────────────────────────

class SessionEventsView(APIView):
    """
    GET  /api/live/sessions/{id}/events/  — list events for session
    POST /api/live/sessions/{id}/events/  — create a match event
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), CanOperateLiveSession()]
        return [IsAuthenticated(), CanAccessLiveMode()]

    def get(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        events = session.match_events.select_related("team", "created_by").all()
        return Response(LiveMatchEventSerializer(events, many=True, context={"request": request}).data)

    def post(self, request, session_id):
        from django.utils import timezone
        from apps.matches.models import Team

        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        ser = LiveMatchEventCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data

        # Resolve team if provided
        team = None
        if d.get("team_id"):
            org = request.user.organization
            try:
                team = Team.objects.get(pk=d["team_id"], organization=org)
            except Team.DoesNotExist:
                return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)

        evt_type = d["event_type"]

        # ── Football rule validation ──────────────────────
        existing_events = session.match_events.all()

        # Singleton check for half_time and full_time
        LIVE_SINGLETONS = {"half_time", "full_time"}
        if evt_type in LIVE_SINGLETONS:
            if existing_events.filter(event_type=evt_type).exists():
                label = evt_type.replace("_", " ").title()
                return Response(
                    {"detail": f"A '{label}' event already exists for this session."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Sub limit — max 5 per team (IFAB Law 3)
        if evt_type == "substitution" and team is not None:
            sub_count = existing_events.filter(
                event_type="substitution", team=team,
            ).count()
            if sub_count >= 5:
                return Response(
                    {"detail": f"{team.name} already has 5 substitutions (maximum allowed per match)."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # In-play check — goals/cards/subs/fouls need a kick_off first
        IN_PLAY = {"goal", "yellow_card", "red_card", "substitution",
                   "penalty", "corner", "free_kick", "offside", "injury"}
        if evt_type in IN_PLAY:
            has_kickoff = existing_events.filter(event_type="kick_off").exists()
            is_after_ft = existing_events.filter(event_type="full_time").exists()
            if not has_kickoff:
                return Response(
                    {"detail": "Add a Kick Off event first before recording in-play events."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if is_after_ft:
                return Response(
                    {"detail": "The match has ended (Full Time). No more in-play events allowed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Team required for player events
        TEAM_REQUIRED = {"goal", "yellow_card", "red_card", "substitution"}
        if evt_type in TEAM_REQUIRED and team is None:
            return Response(
                {"detail": f"Team is required for '{evt_type}' events."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        event = LiveMatchEvent.objects.create(
            live_session=session,
            event_type=d["event_type"],
            event_timestamp=timezone.now(),
            offset_seconds=d.get("offset_seconds"),
            team=team,
            primary_player_name=d.get("primary_player_name", ""),
            secondary_player_name=d.get("secondary_player_name", ""),
            note=d.get("note", ""),
            source=LiveMatchEvent.Source.MANUAL,
            created_by=request.user,
        )

        # Real-time sync to MatchEvent (public timeline + scores)
        from .services.event_sync_service import sync_live_event_to_match
        sync_live_event_to_match(event)

        logger.info("Event %s created for session %s: %s", event.pk, session.pk, event.event_type)
        return Response(
            LiveMatchEventSerializer(event, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class EventDetailView(APIView):
    """
    GET    /api/live/events/{id}/  — event detail
    PATCH  /api/live/events/{id}/  — update event
    DELETE /api/live/events/{id}/  — delete event
    """

    def get_permissions(self):
        if self.request.method in ("PATCH", "DELETE"):
            return [IsAuthenticated(), CanOperateLiveSession()]
        return [IsAuthenticated(), CanAccessLiveMode()]

    def _get_event(self, user, event_id):
        org = getattr(user, "organization", None)
        if not org:
            return None
        return LiveMatchEvent.objects.filter(
            pk=event_id, live_session__organization=org
        ).select_related("team", "created_by").first()

    def get(self, request, event_id):
        event = self._get_event(request.user, event_id)
        if not event:
            return Response({"detail": "Event not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(LiveMatchEventSerializer(event, context={"request": request}).data)

    def patch(self, request, event_id):
        from apps.matches.models import Team

        event = self._get_event(request.user, event_id)
        if not event:
            return Response({"detail": "Event not found."}, status=status.HTTP_404_NOT_FOUND)

        # Allow updating select fields
        for field in ("primary_player_name", "secondary_player_name", "note"):
            if field in request.data:
                setattr(event, field, request.data[field])

        if "team_id" in request.data:
            if request.data["team_id"]:
                org = request.user.organization
                try:
                    event.team = Team.objects.get(pk=request.data["team_id"], organization=org)
                except Team.DoesNotExist:
                    return Response({"detail": "Team not found."}, status=status.HTTP_404_NOT_FOUND)
            else:
                event.team = None

        event.save()

        # Real-time sync to MatchEvent
        from .services.event_sync_service import sync_live_event_to_match
        sync_live_event_to_match(event)

        return Response(LiveMatchEventSerializer(event, context={"request": request}).data)

    def delete(self, request, event_id):
        event = self._get_event(request.user, event_id)
        if not event:
            return Response({"detail": "Event not found."}, status=status.HTTP_404_NOT_FOUND)

        # Remove mirrored MatchEvent before deleting live event
        from .services.event_sync_service import delete_match_event_for
        delete_match_event_for(event)

        event.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ─── Save to Match ───────────────────────────────────────────────────


class SaveToMatchView(APIView):
    """POST /api/live/sessions/{id}/save-to-match/ — import live data into Match."""
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        if not session.match_id:
            return Response({"detail": "No linked match record."}, status=status.HTTP_400_BAD_REQUEST)

        from services.post_live_import import import_post_live_to_match, ImportError as ImportErr
        from apps.matches.serializers import MatchSerializer

        try:
            match = import_post_live_to_match(session.match_id, request.user)
        except ImportErr as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(MatchSerializer(match, context={"request": request}).data)


# ─── Watch (spectator) endpoints ─────────────────────────────────────────


class WatchableSessionsView(APIView):
    """
    GET /api/live/watch/ — list running org_only/public sessions in the user's org.
    Any authenticated org member can call this.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        org = getattr(request.user, "organization", None)
        if not org:
            return Response([], status=status.HTTP_200_OK)
        qs = LiveSession.objects.filter(
            organization=org,
            visibility__in=[LiveSession.Visibility.ORG_ONLY, LiveSession.Visibility.PUBLIC],
            status__in=[LiveSession.Status.RUNNING, LiveSession.Status.STREAM_READY],
        )
        return Response(
            LiveSessionSerializer(qs, many=True, context={"request": request}).data
        )


class WatchSessionDetailView(APIView):
    """
    GET /api/live/watch/<session_id>/ — get detail for a public running session.
    """
    permission_classes = [IsAuthenticated]

    def _get_watchable_session(self, user, session_id):
        org = getattr(user, "organization", None)
        if not org:
            return None
        return LiveSession.objects.filter(
            pk=session_id,
            organization=org,
            visibility__in=[LiveSession.Visibility.ORG_ONLY, LiveSession.Visibility.PUBLIC],
        ).first()

    def get(self, request, session_id):
        session = self._get_watchable_session(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found or not public."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class WatchSessionEventsView(APIView):
    """
    GET /api/live/watch/<session_id>/events/ — events for a public session.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, session_id):
        org = getattr(request.user, "organization", None)
        if not org:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        session = LiveSession.objects.filter(
            pk=session_id, organization=org,
            visibility__in=[LiveSession.Visibility.ORG_ONLY, LiveSession.Visibility.PUBLIC],
        ).first()
        if not session:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        events = session.match_events.all().order_by("offset_seconds")
        return Response(
            LiveMatchEventSerializer(events, many=True, context={"request": request}).data
        )


class WatchSessionIncidentsView(APIView):
    """
    GET /api/live/watch/<session_id>/incidents/ — incidents for a public session (limited fields).
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, session_id):
        org = getattr(request.user, "organization", None)
        if not org:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        session = LiveSession.objects.filter(
            pk=session_id, organization=org,
            visibility__in=[LiveSession.Visibility.ORG_ONLY, LiveSession.Visibility.PUBLIC],
        ).first()
        if not session:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        incidents = session.incidents.all().order_by("-created_at")
        return Response(
            LiveIncidentSerializer(incidents, many=True, context={"request": request}).data
        )


class SessionTogglePublicView(APIView):
    """
    POST /api/live/sessions/<id>/toggle-public/ — set session visibility.
    Accepts { "visibility": "private"|"org_only"|"public" }.
    Falls back to toggling org_only/private for backward compat if no body.
    Only org admins (and system owners) can change visibility.
    """
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        # Only org admins (and system owners) may change session visibility
        if not is_org_admin(request.user) and not is_system_owner(request.user):
            return Response(
                {"detail": "Only organisation admins can change session visibility."},
                status=status.HTTP_403_FORBIDDEN,
            )
        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        new_vis = request.data.get("visibility")
        if new_vis:
            valid = {c[0] for c in LiveSession.Visibility.choices}
            if new_vis not in valid:
                return Response(
                    {"detail": f"Invalid visibility. Choose from: {sorted(valid)}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            session.visibility = new_vis
        else:
            # Legacy toggle: private ↔ org_only
            session.visibility = (
                LiveSession.Visibility.PRIVATE
                if session.visibility != LiveSession.Visibility.PRIVATE
                else LiveSession.Visibility.ORG_ONLY
            )

        session.is_public = session.visibility != LiveSession.Visibility.PRIVATE
        session.save(update_fields=["visibility", "is_public"])
        return Response(
            LiveSessionSerializer(session, context={"request": request}).data
        )


class WatchPreviewSegmentView(APIView):
    """
    GET /api/live/watch/<session_id>/preview-segment/ — get latest segment for a public session.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, session_id):
        org = getattr(request.user, "organization", None)
        if not org:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        session = LiveSession.objects.filter(
            pk=session_id, organization=org,
            visibility__in=[LiveSession.Visibility.ORG_ONLY, LiveSession.Visibility.PUBLIC],
        ).first()
        if not session:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        from .utils.media_paths import preview_segment_path
        from pathlib import Path
        from django.conf import settings
        import os

        rel_path = preview_segment_path(session.pk)
        abs_path = Path(settings.MEDIA_ROOT) / rel_path
        if abs_path.exists():
            url = request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_path}")
            mtime = os.path.getmtime(abs_path)
            return Response({"segment_url": url, "segment_ts": mtime})
        return Response({"segment_url": None, "segment_ts": None})


class SessionConfirmPublishView(APIView):
    """
    POST /api/live/sessions/<id>/confirm-publish/
    After a public live session stops, the operator decides whether to
    publish the linked Match to the public site.

    Body: { "publish": true|false }
    """
    permission_classes = [IsAuthenticated, CanOperateLiveSession]

    def post(self, request, session_id):
        from django.utils import timezone as tz
        from apps.matches.models import Match

        session = _get_session_for_user(request.user, session_id)
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)

        if session.status not in (LiveSession.Status.STOPPED, LiveSession.Status.STOPPING):
            return Response(
                {"detail": "Session must be stopped before confirming publication."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        match = session.match
        if not match:
            return Response({"detail": "No linked match record."}, status=status.HTTP_404_NOT_FOUND)

        publish = request.data.get("publish", False)
        update_fields = ["publish_after_live_prompt_shown"]
        match.publish_after_live_prompt_shown = True

        if publish:
            match.visibility = Match.Visibility.PUBLIC
            match.public_publish_confirmed_at = tz.now()
            match.public_publish_confirmed_by = request.user
            update_fields += ["visibility", "public_publish_confirmed_at", "public_publish_confirmed_by"]
        else:
            # Ensure match stays org_only
            if match.visibility == Match.Visibility.PUBLIC:
                match.visibility = Match.Visibility.ORG_ONLY
                update_fields.append("visibility")

        match.save(update_fields=update_fields)

        log_action(
            action="post_live_publish_decision",
            actor=request.user,
            target=match,
            old_state={"was_live_public": match.was_live_public},
            new_state={"publish": publish, "visibility": match.visibility},
        )

        from apps.matches.serializers import MatchSerializer
        return Response(MatchSerializer(match, context={"request": request}).data)
