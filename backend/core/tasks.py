# core/tasks.py
"""
Celery tasks for asynchronous video processing.

This module contains tasks for:
1. Video tracking (player detection and tracking)
2. Stats extraction and database updates
3. Progress reporting
"""
import os
import json
import logging
from datetime import datetime
from pathlib import Path

from celery import shared_task
from django.utils import timezone
from django.db import transaction

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2)
def process_video_tracking(self, job_id: int):
    """
    Celery task to run video tracking for a ProcessingJob.
    
    This task:
    1. Gets the video file from MatchMedia
    2. Runs ByteTrack tracking
    3. Extracts player statistics
    4. Updates database with results
    
    Args:
        job_id: ProcessingJob ID to process
    """
    from core.models import ProcessingJob, Match, MatchMedia, PlayerStat, MatchResult
    from core.services.tracking_service import TrackingService
    
    try:
        job = ProcessingJob.objects.select_related('match').get(id=job_id)
    except ProcessingJob.DoesNotExist:
        logger.error(f"Job {job_id} not found")
        return {'error': f'Job {job_id} not found'}
    
    match = job.match
    
    # Update job status
    job.status = 'RUNNING'
    job.started_at = timezone.now()
    job.progress = 5
    job.save(update_fields=['status', 'started_at', 'progress'])
    
    try:
        # Get video file
        media = match.media.filter(file__isnull=False).first()
        if not media:
            # Try external URL
            media = match.media.filter(external_url__isnull=False).first()
            if not media:
                raise ValueError("No video file found for this match")
        
        # Get video path
        if media.file:
            from django.conf import settings
            video_path = Path(settings.MEDIA_ROOT) / str(media.file)
        else:
            # For external URLs, would need to download first
            # For now, raise error
            raise ValueError("External URL videos not yet supported for tracking")
        
        if not video_path.exists():
            raise FileNotFoundError(f"Video file not found: {video_path}")
        
        logger.info(f"Starting tracking for job {job_id}, video: {video_path}")
        
        # Progress callback
        def update_progress(pct, msg):
            job.progress = int(pct)
            job.save(update_fields=['progress'])
            logger.info(f"Job {job_id}: {pct}% - {msg}")
        
        update_progress(10, "Running player tracking...")
        
        # Run tracking
        result = TrackingService.run_tracking(
            video_path=str(video_path),
            match_id=match.id,
            progress_callback=update_progress,
            write_video=False  # Set True if annotated video needed
        )
        
        if not result.get('success'):
            raise RuntimeError(result.get('error', 'Tracking failed'))
        
        summary = result['summary']
        
        update_progress(80, "Extracting player statistics...")
        
        # Extract and save player stats
        track_stats = TrackingService.extract_player_stats(summary, match.id)
        
        with transaction.atomic():
            # Clear existing unlinked stats for this match
            # (Keep stats that are linked to actual players)
            PlayerStat.objects.filter(
                match=match,
                player__isnull=True  # Only delete unlinked track stats
            ).delete()
            
            # Note: For now, we store track-level stats in extra JSON
            # Real player linking would require jersey detection or manual mapping
            
            # Create or update MatchResult with tracking summary
            match_result, created = MatchResult.objects.update_or_create(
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
                            'aggregate': summary.get('aggregate_stats', {}),
                            'timestamp': datetime.now().isoformat()
                        }
                    }
                }
            )
            
            # Update match status
            match.status = 'COMPLETED'
            match.result_status = 'READY'
            match.save(update_fields=['status', 'result_status'])
            
            # Update job
            job.status = 'SUCCESS'
            job.progress = 100
            job.finished_at = timezone.now()
            job.save(update_fields=['status', 'progress', 'finished_at'])
        
        logger.info(f"Job {job_id} completed successfully. Found {len(track_stats)} tracks.")
        
        return {
            'success': True,
            'job_id': job_id,
            'match_id': match.id,
            'tracks_found': len(track_stats),
            'output_dir': result['output_dir']
        }
        
    except Exception as e:
        logger.exception(f"Job {job_id} failed: {e}")
        
        job.status = 'FAILED'
        job.error_message = str(e)[:500]
        job.finished_at = timezone.now()
        job.save(update_fields=['status', 'error_message', 'finished_at'])
        
        match.result_status = 'FAILED'
        match.save(update_fields=['result_status'])
        
        # Retry on certain errors
        if 'timeout' in str(e).lower() and self.request.retries < self.max_retries:
            raise self.retry(exc=e, countdown=60)
        
        return {
            'success': False,
            'job_id': job_id,
            'error': str(e)
        }


@shared_task
def cleanup_old_tracking_outputs(days_old: int = 30):
    """
    Cleanup tracking output files older than N days.
    Run periodically via celery beat.
    """
    from core.services.tracking_service import TrackingService
    import shutil
    
    output_root = TrackingService.OUTPUT_ROOT
    if not output_root.exists():
        return {'cleaned': 0}
    
    cutoff = timezone.now() - timezone.timedelta(days=days_old)
    cleaned = 0
    
    for match_dir in output_root.iterdir():
        if match_dir.is_dir():
            # Check modification time
            mtime = datetime.fromtimestamp(match_dir.stat().st_mtime, tz=timezone.utc)
            if mtime < cutoff:
                shutil.rmtree(match_dir)
                cleaned += 1
                logger.info(f"Cleaned old tracking output: {match_dir}")
    
    return {'cleaned': cleaned}
