# core/api/views/processing.py
import logging
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.conf import settings

from core.models import Match, ProcessingJob, OrganisationMember, MatchResult
from core.permissions import IsOrgAdmin
from core.api.serializers.processing import ProcessingJobSerializer, SimulateJobSerializer

logger = logging.getLogger(__name__)


class StartProcessingView(APIView):
    """Start video processing for a match."""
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
        active = match.jobs.filter(job_type="AI_ANALYSIS", status__in=["QUEUED", "RUNNING"]).first()
        if active:
            ser = ProcessingJobSerializer(active)
            return Response({"detail": "Job already active", "job": ser.data}, status=status.HTTP_409_CONFLICT)

        # Create AI analysis job
        job = ProcessingJob.objects.create(
            match=match,
            job_type="AI_ANALYSIS",
            status="QUEUED",
            progress=0,
            created_by=request.user,
        )

        # Move match to PROCESSING immediately
        match.status = "PROCESSING"
        match.result_status = "PENDING"
        match.save(update_fields=["status", "result_status"])

        # Try to dispatch Celery task, fall back to synchronous if Redis not available
        celery_dispatched = False
        try:
            from core.tasks import process_video_tracking
            # Test if Redis/Celery is working by checking broker connection
            from config.celery import app as celery_app
            celery_app.control.ping(timeout=0.5)
            process_video_tracking.delay(job.id)
            celery_dispatched = True
            logger.info(f"Dispatched tracking task for job {job.id}, match {match.id}")
        except Exception as e:
            logger.warning(f"Celery unavailable ({e}), running synchronously")
        
        # If Celery not available, run synchronously in a thread
        if not celery_dispatched:
            import threading
            from core.services import TrackingService
            from pathlib import Path
            
            def run_sync():
                try:
                    job.status = "RUNNING"
                    job.started_at = timezone.now()
                    job.save()
                    
                    # Get video path
                    media = match.media.filter(file__isnull=False).first()
                    if media and media.file:
                        video_path = Path(settings.MEDIA_ROOT) / str(media.file)
                        if video_path.exists():
                            result = TrackingService.run_tracking(
                                video_path=str(video_path),
                                match_id=match.id
                            )
                            if result.get('success'):
                                # Save results
                                from core.models import MatchResult
                                summary = result['summary']
                                track_stats = TrackingService.extract_player_stats(summary, match.id)
                                
                                MatchResult.objects.update_or_create(
                                    match=match,
                                    defaults={
                                        'summary_json': {
                                            'tracking': {
                                                'total_tracks': summary.get('total_tracks', 0),
                                                'total_detections': summary.get('total_detections', 0),
                                                'processing_time_sec': summary.get('processing_time_sec', 0),
                                                'video_fps': summary.get('video_fps', 30),
                                                'total_frames': summary.get('total_frames', 0),
                                                'tracks': track_stats,
                                                'aggregate': summary.get('aggregate_stats', {})
                                            }
                                        }
                                    }
                                )
                                job.status = "SUCCESS"
                                job.progress = 100
                                match.status = "COMPLETED"
                                match.result_status = "READY"
                            else:
                                raise Exception("Tracking failed")
                        else:
                            raise FileNotFoundError(f"Video not found: {video_path}")
                    else:
                        raise ValueError("No video file found")
                    
                except Exception as ex:
                    logger.exception(f"Sync tracking failed: {ex}")
                    job.status = "FAILED"
                    job.error_message = str(ex)[:500]
                    match.result_status = "FAILED"
                finally:
                    job.finished_at = timezone.now()
                    job.save()
                    match.save()
            
            thread = threading.Thread(target=run_sync, daemon=True)
            thread.start()
            logger.info(f"Started synchronous tracking for job {job.id}")

        ser = ProcessingJobSerializer(job)
        return Response(ser.data, status=status.HTTP_201_CREATED)


class ProcessingStatusView(APIView):
    """Get processing status for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        latest = match.jobs.order_by("-created_at").first()
        if not latest:
            return Response({"detail": "No jobs yet"}, status=status.HTTP_404_NOT_FOUND)

        # Get tracking results if available
        tracking_data = None
        if latest.status == "SUCCESS":
            try:
                result = match.result
                tracking_data = result.summary_json.get('tracking', {})
            except MatchResult.DoesNotExist:
                pass

        ser = ProcessingJobSerializer(latest)
        return Response({
            "match_status": match.status,
            "result_status": match.result_status,
            "job": ser.data,
            "tracking": tracking_data
        })


class SimulateJobView(APIView):
    """Simulate job progress (dev/demo only)."""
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
