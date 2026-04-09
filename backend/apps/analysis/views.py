import logging
import os

from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.conf import settings as django_settings
from django.utils import timezone
from apps.roles_permissions.permissions import OrgAccessActive
from apps.roles_permissions.utils import user_has_permission, user_has_plan_feature, get_user_organization
from apps.subscriptions.services.subscription_service import can_run_analysis, increment_analysis_usage
from apps.matches.models import Match
from apps.matches.views import _org_match_queryset
from .models import AnalysisJob, FoulCandidate, FoulReviewJob, MatchFoulIncident, PitchCalibration
from .serializers import AnalysisJobSerializer, FoulCandidateSerializer, FoulReviewJobSerializer, MatchFoulIncidentSerializer, PitchCalibrationSerializer
from . import services

logger = logging.getLogger(__name__)


def _has_active_live_session(user, match=None):
    """Return True if the specific match (or org) has a running/stream_ready live session."""
    org = get_user_organization(user)
    if not org:
        return False
    from apps.live_mode.models import LiveSession
    qs = LiveSession.objects.filter(
        organization=org,
        status__in=[LiveSession.Status.RUNNING, LiveSession.Status.STREAM_READY],
    )
    if match is not None:
        qs = qs.filter(match=match)
    return qs.exists()


def _analysis_qs(user, base_qs=None):
    """Filter AnalysisJob queryset based on user org + role. No creator fallbacks."""
    qs = base_qs if base_qs is not None else AnalysisJob.objects.all()
    org = get_user_organization(user)
    if getattr(user, "is_system_owner", False) and not org:
        return qs
    if not org:
        return qs.none()
    qs = qs.filter(match__organization=org)
    if not user_has_permission(user, "analysis.view"):
        return qs.none()
    # Scoped roles: only see analysis for matches they can access
    visible_match_ids = _org_match_queryset(user).values_list("pk", flat=True)
    return qs.filter(match_id__in=visible_match_ids)


def _scoped_match_qs(user, base_qs):
    """Scope any match-linked queryset to the user's org + role-visible matches."""
    org = get_user_organization(user)
    if getattr(user, "is_system_owner", False) and not org:
        return base_qs
    if not org:
        return base_qs.none()
    base_qs = base_qs.filter(match__organization=org)
    if not user_has_permission(user, "analysis.view"):
        return base_qs.none()
    visible_match_ids = _org_match_queryset(user).values_list("pk", flat=True)
    return base_qs.filter(match_id__in=visible_match_ids)


class StartAnalysisView(APIView):
    """POST /api/analysis/<match_id>/start/ — trigger AI analysis."""
    permission_classes = [OrgAccessActive]

    def post(self, request, match_id):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        if not user_has_plan_feature(request.user, "basic_analysis"):
            return Response(
                {"detail": "Analysis requires an active subscription.",
                 "code": "plan_feature_required"},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            match = _org_match_queryset(request.user).get(pk=match_id)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if _has_active_live_session(request.user, match):
            return Response(
                {"detail": "Cannot start analysis while a live session is running for this match. End the live session first.",
                 "code": "live_session_active"},
                status=status.HTTP_409_CONFLICT,
            )

        # Analysis run limit check (Free: 5/month, Premium: unlimited)
        org = get_user_organization(request.user)
        if org:
            allowed, reason, usage_info = can_run_analysis(org)
            if not allowed:
                return Response(
                    {"detail": reason, "code": "analysis_limit_reached", "usage": usage_info},
                    status=status.HTTP_403_FORBIDDEN,
                )

        try:
            job = services.start_analysis(match, request.user)
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_409_CONFLICT)

        # Increment analysis usage after successful start
        if org:
            increment_analysis_usage(org)

        serializer = AnalysisJobSerializer(job, context={"request": request})
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class AnalysisStatusView(generics.RetrieveAPIView):
    """GET /api/analysis/<job_id>/status/ — poll job progress."""
    permission_classes = [OrgAccessActive]
    serializer_class = AnalysisJobSerializer

    def get_queryset(self):
        return _analysis_qs(self.request.user)


class AnalysisResultView(generics.RetrieveAPIView):
    """GET /api/analysis/<job_id>/result/ — get completed result."""
    permission_classes = [OrgAccessActive]
    serializer_class = AnalysisJobSerializer

    def get_queryset(self):
        return _analysis_qs(
            self.request.user,
            AnalysisJob.objects.filter(status=AnalysisJob.Status.COMPLETED),
        )


class CancelAnalysisView(APIView):
    """POST /api/analysis/<job_id>/cancel/ — cancel a running job."""
    permission_classes = [OrgAccessActive]

    def post(self, request, job_id):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            org = get_user_organization(request.user)
            lookup = {"pk": job_id, "status__in": ["pending", "running"]}
            if org:
                lookup["match__organization"] = org
            if not user_has_permission(request.user, "analysis.view"):
                lookup["requested_by"] = request.user
            job = AnalysisJob.objects.get(**lookup)
        except AnalysisJob.DoesNotExist:
            return Response({"detail": "No active job found."}, status=status.HTTP_404_NOT_FOUND)

        job.status = AnalysisJob.Status.CANCELLED
        job.completed_at = timezone.now()
        job.save(update_fields=["status", "completed_at"])

        from apps.matches.services.match_lifecycle_service import transition_status
        transition_status(job.match, Match.Status.UPLOADED)

        return Response(AnalysisJobSerializer(job, context={"request": request}).data)


class MatchAnalysisListView(generics.ListAPIView):
    """GET /api/analysis/match/<match_id>/ — list all jobs for a match."""
    permission_classes = [OrgAccessActive]
    serializer_class = AnalysisJobSerializer

    def get_queryset(self):
        base = AnalysisJob.objects.filter(match_id=self.kwargs["match_id"])
        return _analysis_qs(self.request.user, base)


# ─── Pitch Calibration ─────────────────────────────────────────────

class CalibrationView(APIView):
    """
    GET  /api/analysis/calibration/<match_id>/  — fetch calibration
    POST /api/analysis/calibration/<match_id>/  — create or update
    """
    permission_classes = [OrgAccessActive]

    def _check_perm(self, request):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        return None

    def _get_match(self, request, match_id):
        try:
            return _org_match_queryset(request.user).get(pk=match_id)
        except Match.DoesNotExist:
            return None

    def get(self, request, match_id):
        # Read access: anyone who can view the match
        match = self._get_match(request, match_id)
        if match is None:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
        try:
            cal = match.pitch_calibration
            return Response(PitchCalibrationSerializer(cal).data)
        except PitchCalibration.DoesNotExist:
            # Return a default empty payload so the frontend never sees a 404
            # just because the user hasn't calibrated yet.
            return Response({
                "id": None,
                "match": match.pk,
                "frame_index": 0,
                "image_points": [],
                "pitch_points": [],
                "court_width": 68.0,
                "court_length": 105.0,
                "notes": "",
                "is_valid": False,
                "quality": None,
                "avg_error": None,
                "max_error": None,
                "quality_details": None,
                "created_at": None,
                "updated_at": None,
            })

    def post(self, request, match_id):
        denied = self._check_perm(request)
        if denied:
            return denied
        match = self._get_match(request, match_id)
        if match is None:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            instance = match.pitch_calibration
            serializer = PitchCalibrationSerializer(instance, data=request.data, partial=True)
        except PitchCalibration.DoesNotExist:
            data = {**request.data, "match": match.pk}
            serializer = PitchCalibrationSerializer(data=data)

        serializer.is_valid(raise_exception=True)
        cal = serializer.save(created_by=request.user)

        # Compute quality assessment
        from .calibration_quality import assess_calibration
        assessment = assess_calibration(
            cal.image_points,
            cal.pitch_points,
            court_width=cal.court_width,
            court_length=cal.court_length,
        )

        cal.quality = assessment["quality"]
        cal.avg_error = assessment["avg_error"]
        cal.max_error = assessment["max_error"]
        cal.quality_details = assessment

        # Auto-invalidate if quality is truly unusable
        if assessment["quality"] == "invalid":
            cal.is_valid = False

        cal.save(update_fields=["quality", "avg_error", "max_error", "quality_details", "is_valid"])

        return Response(PitchCalibrationSerializer(cal).data, status=status.HTTP_200_OK)


class ExtractFrameView(APIView):
    """
    GET /api/analysis/frame/<match_id>/?index=0&force=false
    Returns JSON ``{"frame_url": "/media/calibration_frames/..."}``

    Extracts a video frame once and caches it on disk so subsequent
    requests are instant.  Pass ``?force=true`` to regenerate.
    """
    permission_classes = [OrgAccessActive]

    def get(self, request, match_id):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        # ── Match lookup ───────────────────────────────────────────
        try:
            match = _org_match_queryset(request.user).get(pk=match_id)
        except Match.DoesNotExist:
            return Response(
                {"detail": "Match not found.", "code": "match_not_found"},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not match.video:
            return Response(
                {"detail": "No video file attached to this match.", "code": "no_video"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── Parse params ───────────────────────────────────────────
        try:
            frame_index = int(request.query_params.get("index", 0))
        except (TypeError, ValueError):
            return Response(
                {"detail": "Invalid frame index.", "code": "invalid_index"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if frame_index < 0:
            return Response(
                {"detail": "Invalid frame index.", "code": "invalid_index"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        force = request.query_params.get("force", "").lower() in ("true", "1")

        # ── Cached frame path ──────────────────────────────────────
        rel_dir = os.path.join("calibration_frames", str(match_id))
        abs_dir = os.path.join(django_settings.MEDIA_ROOT, rel_dir)
        filename = f"frame_{frame_index}.jpg"
        abs_path = os.path.join(abs_dir, filename)
        media_url = f"{django_settings.MEDIA_URL}{rel_dir}/{filename}"

        if not force and os.path.isfile(abs_path):
            return Response({"frame_url": media_url})

        # ── Check OpenCV availability ──────────────────────────────
        try:
            import cv2  # noqa: E402 — lazy import so server starts even if cv2 is missing
        except ImportError:
            logger.error(
                "cv2 (opencv-python-headless) could not be imported. "
                "Install with: pip install opencv-python-headless>=4.8"
            )
            return Response(
                {
                    "detail": "Video processing dependency (opencv-python) is missing on the server. "
                               "Restart the server after installing opencv-python-headless.",
                    "code": "opencv_missing",
                },
                status=status.HTTP_501_NOT_IMPLEMENTED,
            )

        # ── Verify video file exists on disk ───────────────────────
        video_path = match.video.path
        if not os.path.isfile(video_path):
            return Response(
                {
                    "detail": "The source video file could not be found on the server.",
                    "code": "video_file_missing",
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        # ── Extract frame ──────────────────────────────────────────
        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            return Response(
                {
                    "detail": "Could not open the video file for frame extraction.",
                    "code": "video_open_failed",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        try:
            total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            # Some containers (e.g. WebM) report unreliable frame counts;
            # skip the range check when the count is non-positive and just
            # attempt to read the requested frame directly.
            if total > 0 and frame_index >= total:
                return Response(
                    {
                        "detail": f"Frame index {frame_index} is out of range (video has {total} frames).",
                        "code": "index_out_of_range",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if total > 0:
                cap.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
            else:
                # Seek by time for containers without reliable frame count
                fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
                cap.set(cv2.CAP_PROP_POS_MSEC, (frame_index / fps) * 1000)
            ok, frame = cap.read()
            if not ok:
                return Response(
                    {
                        "detail": "Frame extraction failed — could not decode the requested frame.",
                        "code": "frame_read_failed",
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            os.makedirs(abs_dir, exist_ok=True)
            cv2.imwrite(abs_path, frame, [cv2.IMWRITE_JPEG_QUALITY, 85])

            height, width = frame.shape[:2]
        finally:
            cap.release()

        return Response({
            "frame_url": media_url,
            "frame_index": frame_index,
            "width": width,
            "height": height,
        })


# ─── Foul Review ───────────────────────────────────────────────────

class StartFoulReviewView(APIView):
    """POST /api/analysis/foul-review/<match_id>/start/ — trigger foul review."""
    permission_classes = [OrgAccessActive]

    def post(self, request, match_id):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        if not user_has_plan_feature(request.user, "foul_review"):
            return Response(
                {"detail": "AI Foul Review requires a Premium subscription. Upgrade your plan to access this feature.",
                 "code": "plan_feature_required"},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            match = _org_match_queryset(request.user).get(pk=match_id)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if _has_active_live_session(request.user, match):
            return Response(
                {"detail": "Cannot start foul review while a live session is running for this match. End the live session first.",
                 "code": "live_session_active"},
                status=status.HTTP_409_CONFLICT,
            )

        window_s = float(request.data.get("window_s", 3.0))
        stride_s = float(request.data.get("stride_s", 1.5))
        threshold = float(request.data.get("threshold", 0.5))

        try:
            job = services.start_foul_review(
                match, request.user,
                window_s=window_s, stride_s=stride_s, threshold=threshold,
            )
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_409_CONFLICT)

        serializer = FoulReviewJobSerializer(job, context={"request": request})
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class FoulReviewStatusView(generics.RetrieveAPIView):
    """GET /api/analysis/foul-review/<pk>/status/ — poll foul review progress."""
    permission_classes = [OrgAccessActive]
    serializer_class = FoulReviewJobSerializer

    def get_queryset(self):
        user = self.request.user
        org = get_user_organization(user)
        qs = FoulReviewJob.objects.all()
        if getattr(user, "is_system_owner", False) and not org:
            return qs
        if org:
            qs = qs.filter(match__organization=org)
        else:
            qs = qs.filter(requested_by=user)
        if not user_has_permission(user, "analysis.view"):
            qs = qs.filter(requested_by=user)
        return qs


class FoulReviewResultView(generics.RetrieveAPIView):
    """GET /api/analysis/foul-review/<pk>/result/ — get completed foul review."""
    permission_classes = [OrgAccessActive]
    serializer_class = FoulReviewJobSerializer

    def get_queryset(self):
        user = self.request.user
        org = get_user_organization(user)
        qs = FoulReviewJob.objects.filter(status=FoulReviewJob.Status.COMPLETED)
        if getattr(user, "is_system_owner", False) and not org:
            return qs
        if org:
            qs = qs.filter(match__organization=org)
        else:
            qs = qs.filter(requested_by=user)
        if not user_has_permission(user, "analysis.view"):
            qs = qs.filter(requested_by=user)
        return qs


class MatchFoulReviewListView(generics.ListAPIView):
    """GET /api/analysis/foul-review/match/<match_id>/ — list all foul reviews for a match."""
    permission_classes = [OrgAccessActive]
    serializer_class = FoulReviewJobSerializer

    def get_queryset(self):
        user = self.request.user
        qs = FoulReviewJob.objects.filter(match_id=self.kwargs["match_id"])
        return _scoped_match_qs(user, qs)


class CancelFoulReviewView(APIView):
    """POST /api/analysis/foul-review/<pk>/cancel/ — cancel a running foul review."""
    permission_classes = [OrgAccessActive]

    def post(self, request, pk):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            org = get_user_organization(request.user)
            lookup = {"pk": pk, "status__in": ["pending", "running"]}
            if org:
                lookup["match__organization"] = org
            if not user_has_permission(request.user, "analysis.view"):
                lookup["requested_by"] = request.user
            job = FoulReviewJob.objects.get(**lookup)
        except FoulReviewJob.DoesNotExist:
            return Response({"detail": "No active foul review found."}, status=status.HTTP_404_NOT_FOUND)

        job.cancel_requested = True
        job.cancelled_by = request.user
        job.save(update_fields=["cancel_requested", "cancelled_by"])

        logger.info(
            "Foul review #%d cancel requested by user %s",
            job.pk, request.user.username,
        )

        return Response(FoulReviewJobSerializer(job, context={"request": request}).data)


# ─── Foul Candidate Review ────────────────────────────────────────

class FoulCandidateListView(generics.ListAPIView):
    """GET /api/analysis/foul-candidates/<match_id>/ — list persisted candidates for a match.
    
    Auto-backfills FoulCandidate rows from result_json if a completed
    FoulReviewJob exists but no candidate rows were created yet (e.g.
    jobs completed before the FoulCandidate model was introduced).
    """
    permission_classes = [OrgAccessActive]
    serializer_class = FoulCandidateSerializer

    def get_queryset(self):
        user = self.request.user
        match_id = self.kwargs["match_id"]

        # Only return candidates from the LATEST completed job to avoid
        # duplicates when the user re-runs foul review.
        latest_job = (
            FoulReviewJob.objects.filter(
                match_id=match_id, status=FoulReviewJob.Status.COMPLETED
            )
            .order_by("-completed_at")
            .first()
        )
        if latest_job is None:
            return FoulCandidate.objects.none()

        qs = FoulCandidate.objects.filter(match_id=match_id, foul_review_job=latest_job)
        qs = _scoped_match_qs(user, qs)

        # Auto-backfill if no candidates exist but result_json is available
        if not qs.exists() and latest_job.result_json:
            services.backfill_foul_candidates(latest_job)
            qs = FoulCandidate.objects.filter(match_id=match_id, foul_review_job=latest_job)
            qs = _scoped_match_qs(user, qs)

        return qs.select_related("reviewed_by")


class FoulCandidateReviewView(APIView):
    """PATCH /api/analysis/foul-candidates/<pk>/review/ — update review status/note."""
    permission_classes = [OrgAccessActive]

    def patch(self, request, pk):
        if not user_has_permission(request.user, "analysis.run"):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)
        try:
            candidate = FoulCandidate.objects.select_related("match").get(pk=pk)
        except FoulCandidate.DoesNotExist:
            return Response({"detail": "Candidate not found."}, status=status.HTTP_404_NOT_FOUND)

        # Org scoping: ensure candidate belongs to user's org
        org = get_user_organization(request.user)
        if org and candidate.match.organization_id != org.pk:
            return Response({"detail": "Not authorised."}, status=status.HTTP_403_FORBIDDEN)
        if not user_has_permission(request.user, "analysis.view"):
            return Response({"detail": "Not authorised."}, status=status.HTTP_403_FORBIDDEN)

        review_status = request.data.get("review_status")
        reviewer_note = request.data.get("reviewer_note")

        update_fields = []

        if review_status is not None:
            valid_choices = {c[0] for c in FoulCandidate.ReviewStatus.choices}
            if review_status not in valid_choices:
                return Response(
                    {"detail": f"Invalid review_status. Must be one of: {', '.join(valid_choices)}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            candidate.review_status = review_status
            update_fields.append("review_status")

        if reviewer_note is not None:
            candidate.reviewer_note = reviewer_note
            update_fields.append("reviewer_note")

        if update_fields:
            candidate.reviewed_by = request.user
            candidate.reviewed_at = timezone.now()
            update_fields += ["reviewed_by", "reviewed_at"]
            candidate.save(update_fields=update_fields)

        serializer = FoulCandidateSerializer(candidate)
        return Response(serializer.data)


# ─── Match Foul Incidents (imported from live) ─────────────────────

class MatchFoulIncidentListView(generics.ListAPIView):
    """GET /api/analysis/match-foul-incidents/<match_id>/ — list imported live foul incidents."""
    permission_classes = [OrgAccessActive]
    serializer_class = MatchFoulIncidentSerializer

    def get_queryset(self):
        user = self.request.user
        match_id = self.kwargs["match_id"]
        qs = MatchFoulIncident.objects.filter(match_id=match_id)
        return _scoped_match_qs(user, qs)
