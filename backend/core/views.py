from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.permissions import IsAuthenticated
from .models import Team, OrganisationMember, Player, TeamMembership, Match, OrganisationInvite, MatchMedia, ProcessingJob, LiveSession, LiveEvent
from .permissions import IsOrgAdmin
from .permissions import IsPremiumOrganisation, IsOrgAdmin
from .serializers import TeamSerializer, PlayerSerializer, MatchSerializer, InviteUserSerializer, AcceptInviteSerializer
from django.db.models import Count
from django.core.mail import send_mail
from django.shortcuts import get_object_or_404
from django.contrib.auth import get_user_model
from .serializers import MatchMediaListSerializer, ImportMediaURLSerializer
from django.utils import timezone
from .serializers import ProcessingJobSerializer, SimulateJobSerializer, LiveEventSerializer, CreateLiveEventSerializer
from .permissions import IsOrgAdmin
from .models import StreamConfig, Incident, MatchResult
from .serializers import (
    StreamConfigSerializer, StreamConfigCreateSerializer,
    IncidentSerializer, ManualIncidentCreateSerializer, IncidentOverrideSerializer,
    MatchResultSerializer, IncidentClipUpdateSerializer
)

from django.utils import timezone
from .models import PlayerStat
from .serializers import PlayerStatSerializer
import random
from .models import IncidentVideoRef, StreamConfig

User = get_user_model()



from .serializers import RegisterOrganisationSerializer




class RegisterOrganisationView(APIView):
    permission_classes = []

    def post(self, request):
        serializer = RegisterOrganisationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user, organisation = serializer.save()

        refresh = RefreshToken.for_user(user)

        return Response(
            {
                "refresh": str(refresh),
                "access": str(refresh.access_token),
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                },
                "organisation": {
                    "id": organisation.id,
                    "name": organisation.name,
                    "subscription_plan": organisation.subscription_plan,
                },
            },
            status=status.HTTP_201_CREATED,
        )

class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        membership = OrganisationMember.objects.filter(user=user).first()
        if not membership:
            return Response(
                {"detail": "User has no organisation"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "role": membership.role,
                "organisation": {
                    "id": membership.organisation.id,
                    "name": membership.organisation.name,
                    "subscription_plan": membership.organisation.subscription_plan,
                },
            }
        )
    
class AdminOnlyTestView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def get(self, request):
        return Response({"message": "ORG_ADMIN access confirmed"})


class PremiumOnlyTestView(APIView):
    permission_classes = [IsAuthenticated, IsPremiumOrganisation]

    def get(self, request):
        return Response({"message": "PREMIUM access confirmed"})
    
class TeamListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        membership = OrganisationMember.objects.get(user=request.user)
        teams = Team.objects.filter(organisation=membership.organisation)
        serializer = TeamSerializer(teams, many=True)
        return Response(serializer.data)

    def post(self, request):
        self.check_permissions(request)

        membership = OrganisationMember.objects.get(user=request.user)

        if membership.role != "ORG_ADMIN":
            return Response(
                {"detail": "Only ORG_ADMIN can create teams"},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = TeamSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        serializer.save(organisation=membership.organisation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    

class PlayerListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, team_id):
        players = Player.objects.filter(team_id=team_id)
        serializer = PlayerSerializer(players, many=True)
        return Response(serializer.data)

    def post(self, request, team_id):
        membership = OrganisationMember.objects.get(user=request.user)

        # ORG_ADMIN allowed
        if membership.role == "ORG_ADMIN":
            team = Team.objects.get(id=team_id)

        # MANAGER allowed only for their team
        elif membership.role == "MANAGER":
            if not TeamMembership.objects.filter(
                team_id=team_id, user=request.user
            ).exists():
                return Response(
                    {"detail": "Not manager of this team"},
                    status=status.HTTP_403_FORBIDDEN,
                )
            team = Team.objects.get(id=team_id)

        else:
            return Response(
                {"detail": "Permission denied"},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = PlayerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(team=team)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class MatchListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        membership = OrganisationMember.objects.get(user=request.user)
        matches = Match.objects.filter(
            organisation=membership.organisation
        )
        serializer = MatchSerializer(matches, many=True)
        return Response(serializer.data)

    def post(self, request):
        membership = OrganisationMember.objects.get(user=request.user)

        if membership.role not in ["ORG_ADMIN", "MANAGER"]:
            return Response(
                {"detail": "Permission denied"},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = MatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        serializer.save(organisation=membership.organisation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)




class DashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        membership = OrganisationMember.objects.get(user=request.user)
        org = membership.organisation
        role = membership.role

        data = {
            "organisation": org.name,
            "subscription_plan": org.subscription_plan,
            "role": role,
        }

        if role == "ORG_ADMIN":
            data.update({
                "total_teams": org.teams.count(),
                "total_players": Player.objects.filter(
                    team__organisation=org
                ).count(),
                "total_matches": org.matches.count(),
            })

        elif role == "MANAGER":
            teams = Team.objects.filter(
                members__user=request.user
            )
            data.update({
                "my_teams": teams.count(),
                "my_players": Player.objects.filter(team__in=teams).count(),
                "my_matches": Match.objects.filter(
                    organisation=org
                ).count(),
            })

        elif role in ["COACH", "REFEREE", "ANALYST"]:
            data.update({
                "total_matches": org.matches.count(),
                "total_players": Player.objects.filter(
                    team__organisation=org
                ).count(),
            })

        return Response(data)


class InviteUserView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def post(self, request):
        membership = OrganisationMember.objects.get(user=request.user)

        serializer = InviteUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        invite = OrganisationInvite.objects.create(
            organisation=membership.organisation,
            email=serializer.validated_data["email"],
            role=serializer.validated_data["role"],
        )

        send_mail(
            subject="You are invited to join an organisation",
            message=f"Use this token to accept invite: {invite.token}",
            from_email=None,
            recipient_list=[invite.email],
        )

        return Response({"detail": "Invite sent"}, status=status.HTTP_201_CREATED)


class AcceptInviteView(APIView):
    permission_classes = []

    def post(self, request):
        serializer = AcceptInviteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        invite = get_object_or_404(
            OrganisationInvite,
            token=serializer.validated_data["token"],
            is_used=False,
        )

        user = User.objects.create_user(
            username=serializer.validated_data["username"],
            password=serializer.validated_data["password"],
            email=invite.email,
        )

        OrganisationMember.objects.create(
            user=user,
            organisation=invite.organisation,
            role=invite.role,
        )

        invite.is_used = True
        invite.save()

        return Response({"detail": "Invite accepted"}, status=status.HTTP_201_CREATED)


def _can_manage_match_media(role: str) -> bool:
    return role in ["ORG_ADMIN", "MANAGER"]


class MatchMediaListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        media = MatchMedia.objects.filter(match=match).order_by("-created_at")
        ser = MatchMediaListSerializer(media, many=True, context={"request": request})
        return Response(ser.data)


class MatchMediaUploadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_manage_match_media(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        upload = request.FILES.get("file")
        if not upload:
            return Response({"detail": "file is required"}, status=status.HTTP_400_BAD_REQUEST)

        media = MatchMedia.objects.create(
            match=match,
            uploaded_by=request.user,
            file=upload,
            original_name=getattr(upload, "name", ""),
            size_bytes=getattr(upload, "size", None),
        )

        # Update match status to UPLOADED when media exists
        if match.status == "SCHEDULED":
            match.status = "UPLOADED"
            match.save(update_fields=["status"])

        ser = MatchMediaListSerializer(media, context={"request": request})
        return Response(ser.data, status=status.HTTP_201_CREATED)


class MatchMediaImportURLView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_manage_match_media(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        serializer = ImportMediaURLSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        url = serializer.validated_data["external_url"]

        media = MatchMedia.objects.create(
            match=match,
            uploaded_by=request.user,
            external_url=url,
            original_name=url.split("/")[-1][:255],
        )

        if match.status == "SCHEDULED":
            match.status = "UPLOADED"
            match.save(update_fields=["status"])

        ser = MatchMediaListSerializer(media, context={"request": request})
        return Response(ser.data, status=status.HTTP_201_CREATED)




class StartProcessingView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role not in ["ORG_ADMIN", "MANAGER"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        # Require at least one media item before processing
        if not match.media.exists():
            return Response({"detail": "Upload/import media before processing"}, status=status.HTTP_400_BAD_REQUEST)

        # Prevent duplicate active jobs of same type
        active = match.jobs.filter(job_type="VIDEO_PREP", status__in=["QUEUED", "RUNNING"]).first()
        if active:
            ser = ProcessingJobSerializer(active)
            return Response({"detail": "Job already active", "job": ser.data}, status=status.HTTP_409_CONFLICT)

        job = ProcessingJob.objects.create(
            match=match,
            job_type="VIDEO_PREP",
            status="QUEUED",
            progress=0,
            created_by=request.user,
        )

        # Move match to PROCESSING immediately
        match.status = "PROCESSING"
        match.save(update_fields=["status"])

        ser = ProcessingJobSerializer(job)
        return Response(ser.data, status=status.HTTP_201_CREATED)


class ProcessingStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        latest = match.jobs.order_by("-created_at").first()
        if not latest:
            return Response({"detail": "No jobs yet"}, status=status.HTTP_404_NOT_FOUND)

        ser = ProcessingJobSerializer(latest)
        return Response({
            "match_status": match.status,
            "job": ser.data
        })




class SimulateJobView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def post(self, request, job_id):
        job = get_object_or_404(ProcessingJob, id=job_id)

        serializer = SimulateJobSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data

        if "progress" in data:
            job.progress = data["progress"]

        if "status" in data:
            new_status = data["status"]
            # set timestamps
            if new_status == "RUNNING" and job.started_at is None:
                job.started_at = timezone.now()
            if new_status in ["SUCCESS", "FAILED", "CANCELLED"]:
                job.finished_at = timezone.now()
                if new_status == "SUCCESS":
                    job.progress = 100

            job.status = new_status

        if "error_message" in data:
            job.error_message = data["error_message"]

        job.save()

        # update match status based on job state
        match = job.match
        if job.status == "SUCCESS":
            match.status = "COMPLETED"
            match.save(update_fields=["status"])
        elif job.status in ["FAILED", "CANCELLED"]:
            # keep match as UPLOADED so user can retry later
            match.status = "UPLOADED"
            match.save(update_fields=["status"])
        elif job.status == "RUNNING":
            match.status = "PROCESSING"
            match.save(update_fields=["status"])

        return Response(ProcessingJobSerializer(job).data)


def _can_control_live(role: str) -> bool:
    return role in ["ORG_ADMIN", "REFEREE"]


class LiveStartView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_control_live(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        session, _ = LiveSession.objects.get_or_create(match=match)
        session.is_active = True
        session.started_by = request.user
        session.started_at = session.started_at or timezone.now()
        session.ended_at = None
        session.stream_start_ms = None
        session.time_offset_seconds = 0

        session.save()

        return Response({"detail": "Live started"}, status=status.HTTP_200_OK)


class LiveStopView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_control_live(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        session = get_object_or_404(LiveSession, match=match)
        session.is_active = False
        session.ended_at = timezone.now()
        session.save()

        return Response({"detail": "Live stopped"}, status=status.HTTP_200_OK)


class LiveEventListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)
        session = get_object_or_404(LiveSession, match=match)

        # accept both since_id and since (frontend often uses "since")
        since_id = request.query_params.get("since_id") or request.query_params.get("since")

        qs = session.events.order_by("id")
        if since_id:
            try:
                qs = qs.filter(id__gt=int(since_id))
            except ValueError:
                return Response({"detail": "since_id must be an integer"}, status=status.HTTP_400_BAD_REQUEST)

        ser = LiveEventSerializer(qs, many=True)
        return Response({
            "is_active": session.is_active,
            "stream_start_ms": session.stream_start_ms,
            "time_offset_seconds": session.time_offset_seconds,
            "events": ser.data
        })

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)
        session = get_object_or_404(LiveSession, match=match)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        if not session.is_active:
            return Response({"detail": "Live session not active"}, status=status.HTTP_400_BAD_REQUEST)

        serializer = CreateLiveEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        event_type = data["event_type"]
        payload = data.get("payload", {})

        stream_time_ms = data.get("stream_time_ms", None)

        # Option B: stream timestamp preferred
        if stream_time_ms is not None:
            try:
                stream_ms_val = int(stream_time_ms)
            except (ValueError, TypeError):
                return Response({"detail": "stream_time_ms must be an integer"}, status=status.HTTP_400_BAD_REQUEST)

            # set baseline if missing
            if session.stream_start_ms is None:
                session.stream_start_ms = stream_ms_val
                session.save(update_fields=["stream_start_ms"])

            computed_seconds = (stream_ms_val - session.stream_start_ms) // 1000
            computed_seconds += int(session.time_offset_seconds or 0)
            if computed_seconds < 0:
                computed_seconds = 0

            event = LiveEvent.objects.create(
                session=session,
                created_by=request.user,
                event_type=event_type,
                event_time_seconds=computed_seconds,
                stream_time_ms=stream_ms_val,
                time_source="STREAM",
                payload=payload,
            )
            return Response(LiveEventSerializer(event).data, status=status.HTTP_201_CREATED)

        # Fallback: manual seconds
        event_time_seconds = int(data.get("event_time_seconds", 0) or 0)
        if event_time_seconds < 0:
            event_time_seconds = 0

        event = LiveEvent.objects.create(
            session=session,
            created_by=request.user,
            event_type=event_type,
            event_time_seconds=event_time_seconds,
            stream_time_ms=None,
            time_source="MANUAL",
            payload=payload,
        )
        return Response(LiveEventSerializer(event).data, status=status.HTTP_201_CREATED)

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)
        session = get_object_or_404(LiveSession, match=match)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        if not session.is_active:
            return Response({"detail": "Live session not active"}, status=status.HTTP_400_BAD_REQUEST)

        serializer = CreateLiveEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        event = LiveEvent.objects.create(
            session=session,
            created_by=request.user,
            event_type=serializer.validated_data["event_type"],
            event_time_seconds=serializer.validated_data["event_time_seconds"],
            payload=serializer.validated_data.get("payload", {}),
        )

        return Response(LiveEventSerializer(event).data, status=status.HTTP_201_CREATED)

def _is_premium(org):
    return org.subscription_plan == "PREMIUM"

class StreamConfigView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )
        return Response(StreamConfigSerializer(cfg).data)

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role not in ["ORG_ADMIN", "MANAGER"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = StreamConfigCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )
        cfg.source_type = ser.validated_data["source_type"]
        cfg.stream_url = ser.validated_data.get("stream_url") or None
        cfg.status = "CONFIGURED"
        cfg.last_error = ""
        cfg.save()

        match.analysis_mode = "LIVE"
        match.save(update_fields=["analysis_mode"])

        return Response(StreamConfigSerializer(cfg).data, status=status.HTTP_200_OK)


class StreamConnectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        # enforce premium on backend
        if not _is_premium(membership.organisation):
            return Response({"detail": "Premium subscription required"}, status=status.HTTP_403_FORBIDDEN)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )

        if cfg.status == "NOT_CONFIGURED":
            return Response({"detail": "Configure stream first"}, status=status.HTTP_400_BAD_REQUEST)

        # STUB: real connection later
        cfg.status = "CONNECTING"
        cfg.last_error = ""
        cfg.save()

        return Response({"detail": "Connecting (stub)", "status": cfg.status})


class StreamStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        cfg, _ = StreamConfig.objects.get_or_create(
            match=match, defaults={"created_by": request.user}
        )
        return Response(StreamConfigSerializer(cfg).data)


class MatchIncidentsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        qs = match.incidents.order_by("-created_at")
        return Response(IncidentSerializer(qs, many=True).data)


class ManualIncidentCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = ManualIncidentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        v = ser.validated_data

        # --- compute base event time in ms ---
        if "event_time_ms" in v:
            event_ms = int(v["event_time_ms"])
        elif "event_time_seconds" in v:
            event_ms = int(v["event_time_seconds"]) * 1000
        else:
            event_ms = 0

        # --- compute clip window ---
        if "clip_start_ms" in v and "clip_end_ms" in v:
            clip_start_ms = int(v["clip_start_ms"])
            clip_end_ms = int(v["clip_end_ms"])
        else:
            clip_start_ms = max(0, event_ms - 10_000)
            clip_end_ms = event_ms + 2_000

        # keep seconds field for compatibility
        event_sec = max(0, event_ms // 1000)

        inc = Incident.objects.create(
            match=match,
            source="MANUAL",
            status="OPEN",
            incident_type=v["incident_type"],
            event_time_seconds=event_sec,
            event_time_ms=event_ms,
            clip_start_ms=clip_start_ms,
            clip_end_ms=clip_end_ms,
            payload=v.get("payload", {}),
            created_by=request.user,
        )

        # --- attach video ref if media_id provided (UPLOAD mode) ---
        media_id = v.get("media_id")
        if media_id:
            media = get_object_or_404(MatchMedia, id=media_id, match=match)
            IncidentVideoRef.objects.update_or_create(
                incident=inc,
                defaults={
                    "ref_type": "UPLOAD",
                    "media": media,
                    "hls_url": None,
                },
            )

        return Response(IncidentSerializer(inc, context={"request": request}).data, status=status.HTTP_201_CREATED)

class IncidentClipUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, incident_id):
        membership = OrganisationMember.objects.get(user=request.user)
        inc = get_object_or_404(
            Incident,
            id=incident_id,
            match__organisation=membership.organisation
        )

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = IncidentClipUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data

        start_ms = int(v["clip_start_ms"])
        end_ms = int(v["clip_end_ms"])
        if end_ms <= start_ms:
            return Response(
                {"detail": "clip_end_ms must be greater than clip_start_ms"},
                status=status.HTTP_400_BAD_REQUEST
            )

        inc.clip_start_ms = max(0, start_ms)
        inc.clip_end_ms = max(0, end_ms)

        if "event_time_ms" in v:
            inc.event_time_ms = max(0, int(v["event_time_ms"]))
            inc.event_time_seconds = inc.event_time_ms // 1000

        inc.save(update_fields=["clip_start_ms", "clip_end_ms", "event_time_ms", "event_time_seconds"])
        return Response(IncidentSerializer(inc, context={"request": request}).data)


class IncidentOverrideView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, incident_id):
        membership = OrganisationMember.objects.get(user=request.user)
        inc = get_object_or_404(Incident, id=incident_id, match__organisation=membership.organisation)

        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        ser = IncidentOverrideSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        inc.status = ser.validated_data["status"]
        inc.override_reason = ser.validated_data.get("override_reason", "")
        inc.overridden_by = request.user
        inc.overridden_at = timezone.now()
        inc.save()

        return Response(IncidentSerializer(inc).data)
    
class SimulateAutoTriggerView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        # Only ORG_ADMIN or REFEREE can create auto triggers (demo control)
        if membership.role not in ["ORG_ADMIN", "REFEREE"]:
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        # Create an OPEN incident, source AI (auto trigger)
        # Timestamp: use provided stream_time_ms if sent; else use current seconds 0
        stream_time_ms = request.data.get("stream_time_ms", None)
        if stream_time_ms is not None:
            try:
                stream_time_ms = int(stream_time_ms)
            except (ValueError, TypeError):
                return Response({"detail": "stream_time_ms must be integer"}, status=status.HTTP_400_BAD_REQUEST)
            t_sec = max(0, stream_time_ms // 1000)
        else:
            t_sec = 0

        inc = Incident.objects.create(
            match=match,
            source="AI",             # treat as auto-trigger for now
            status="OPEN",
            incident_type=request.data.get("incident_type", "FOUL_SUSPECT"),
            event_time_seconds=t_sec,
            payload={
                "auto_trigger": True,
                "stream_time_ms": stream_time_ms,
                "reason": request.data.get("reason", "Movement-based trigger"),
                "confidence": request.data.get("confidence", 0.72),
            },
            created_by=request.user,
        )
        cfg = StreamConfig.objects.filter(match=match).first()
        hls_url = getattr(cfg, "hls_url", None) or getattr(cfg, "hls_dvr_url", None) or None

        if hls_url:
            IncidentVideoRef.objects.update_or_create(
                incident=inc,
                defaults={
                    "ref_type": "HLS_DVR",
                    "hls_url": hls_url,
                    "dvr_window_sec": getattr(cfg, "dvr_window_sec", 60),
                    "media": None,
                },
            )
        return Response(IncidentSerializer(inc).data, status=status.HTTP_201_CREATED)

class MatchResultsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        res, _ = MatchResult.objects.get_or_create(match=match)
        return Response({
            "match_id": match.id,
            "analysis_mode": match.analysis_mode,
            "result_status": match.result_status,
            "result": MatchResultSerializer(res).data
        })


class MockResultsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role != "ORG_ADMIN":
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        res, _ = MatchResult.objects.get_or_create(match=match)
        res.summary_json = {
            "note": "Mock results (AI not integrated yet)",
            "fouls_detected": 3,
            "cards": 1,
            "key_moments": [
                {"t": 120, "type": "FOUL"},
                {"t": 450, "type": "CARD"},
            ],
        }
        res.save()

        match.result_status = "READY"
        match.save(update_fields=["result_status"])

        return Response({"detail": "Mock results created", "result": MatchResultSerializer(res).data})



class MatchPlayerStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        qs = PlayerStat.objects.filter(match=match).select_related("player", "player__team").order_by("player__team__name", "player__jersey_number")
        return Response(PlayerStatSerializer(qs, many=True).data)


class MockPlayerStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if membership.role != "ORG_ADMIN":
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        # create basic mock stats for all players in both teams
        players = Player.objects.filter(team__in=[match.home_team, match.away_team]).select_related("team")

        for p in players:
            stat, _ = PlayerStat.objects.get_or_create(match=match, player=p)
            mins = random.choice([30, 45, 60, 75, 90])
            dist = round(random.uniform(2500, 9500), 1)
            stat.minutes_played = mins
            stat.distance_m = dist
            stat.avg_speed_mps = round(dist / max(mins * 60, 1), 2)
            stat.max_speed_mps = round(random.uniform(6.5, 9.5), 2)
            stat.sprints = random.randint(3, 20)
            stat.accelerations = random.randint(5, 30)
            stat.fouls_committed = random.randint(0, 3)
            stat.fouls_suffered = random.randint(0, 3)
            stat.confidence = round(random.uniform(0.65, 0.95), 2)
            stat.extra = {"note": "mock"}
            stat.save()

        return Response({"detail": "Mock player stats generated"})
