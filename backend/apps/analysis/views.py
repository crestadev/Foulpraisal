import logging
import os

from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.conf import settings as django_settings
from django.utils import timezone
from apps.accounts.permissions import IsAdminOrAnalyst, RoleBasedMatchAccess
from apps.matches.models import Match
from .models import AnalysisJob, PitchCalibration
from .serializers import AnalysisJobSerializer, PitchCalibrationSerializer
from . import services

logger = logging.getLogger(__name__)


class StartAnalysisView(APIView):
    """POST /api/analysis/<match_id>/start/ — trigger AI analysis (admin/analyst)."""

    permission_classes = [IsAdminOrAnalyst]

    def post(self, request, match_id):
        try:
            if request.user.role == "admin":
                match = Match.objects.get(pk=match_id)
            else:
                match = Match.objects.get(pk=match_id, uploaded_by=request.user)
        except Match.DoesNotExist:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            job = services.start_analysis(match, request.user)
        except ValueError as e:
            return Response({"detail": str(e)}, status=status.HTTP_409_CONFLICT)

        serializer = AnalysisJobSerializer(job, context={"request": request})
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class AnalysisStatusView(generics.RetrieveAPIView):
    """GET /api/analysis/<job_id>/status/ — poll job progress."""

    serializer_class = AnalysisJobSerializer
    permission_classes = [RoleBasedMatchAccess]

    def get_queryset(self):
        user = self.request.user
        if user.role in ("admin", "referee"):
            return AnalysisJob.objects.all()
        return AnalysisJob.objects.filter(requested_by=user)


class AnalysisResultView(generics.RetrieveAPIView):
    """GET /api/analysis/<job_id>/result/ — get completed result."""

    serializer_class = AnalysisJobSerializer
    permission_classes = [RoleBasedMatchAccess]

    def get_queryset(self):
        user = self.request.user
        qs = AnalysisJob.objects.filter(status=AnalysisJob.Status.COMPLETED)
        if user.role in ("admin", "referee"):
            return qs
        return qs.filter(requested_by=user)


class CancelAnalysisView(APIView):
    """POST /api/analysis/<job_id>/cancel/ — cancel a running job (admin/analyst)."""

    permission_classes = [IsAdminOrAnalyst]

    def post(self, request, job_id):
        try:
            lookup = {"pk": job_id, "status__in": ["pending", "running"]}
            if request.user.role != "admin":
                lookup["requested_by"] = request.user
            job = AnalysisJob.objects.get(**lookup)
        except AnalysisJob.DoesNotExist:
            return Response({"detail": "No active job found."}, status=status.HTTP_404_NOT_FOUND)

        job.status = AnalysisJob.Status.CANCELLED
        job.completed_at = timezone.now()
        job.save(update_fields=["status", "completed_at"])

        job.match.status = Match.Status.UPLOADED
        job.match.save(update_fields=["status"])

        return Response(AnalysisJobSerializer(job, context={"request": request}).data)


class MatchAnalysisListView(generics.ListAPIView):
    """GET /api/analysis/match/<match_id>/ — list all jobs for a match."""

    serializer_class = AnalysisJobSerializer
    permission_classes = [RoleBasedMatchAccess]

    def get_queryset(self):
        user = self.request.user
        if user.role in ("admin", "referee"):
            return AnalysisJob.objects.filter(match_id=self.kwargs["match_id"])
        return AnalysisJob.objects.filter(
            match_id=self.kwargs["match_id"],
            match__uploaded_by=user,
        )


# ─── Pitch Calibration ─────────────────────────────────────────────

class CalibrationView(APIView):
    """
    GET  /api/analysis/calibration/<match_id>/  — fetch calibration
    POST /api/analysis/calibration/<match_id>/  — create or update
    """

    permission_classes = [IsAdminOrAnalyst]

    def _get_match(self, request, match_id):
        try:
            if request.user.role == "admin":
                return Match.objects.get(pk=match_id)
            return Match.objects.get(pk=match_id, uploaded_by=request.user)
        except Match.DoesNotExist:
            return None

    def get(self, request, match_id):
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

    permission_classes = [IsAdminOrAnalyst]

    def get(self, request, match_id):
        # ── Match lookup ───────────────────────────────────────────
        try:
            if request.user.role == "admin":
                match = Match.objects.get(pk=match_id)
            else:
                match = Match.objects.get(pk=match_id, uploaded_by=request.user)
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
            if frame_index >= total:
                return Response(
                    {
                        "detail": f"Frame index {frame_index} is out of range (video has {total} frames).",
                        "code": "index_out_of_range",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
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
