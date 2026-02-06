# core/services/tracking_service.py
"""
Tracking service - interfaces with AI tracking pipeline.

This service manages the execution of player tracking on uploaded videos,
handles progress reporting, and processes results into player statistics.
"""
import os
import json
import subprocess
import threading
import logging
from pathlib import Path
from typing import Callable, Optional, Dict, Any
from datetime import datetime
from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)


class TrackingService:
    """Service for video tracking operations."""
    
    # Paths - adjust based on your deployment
    AI_ROOT = Path(settings.BASE_DIR).parent / "ai"
    AI_VENV_PYTHON = AI_ROOT / "venv" / "Scripts" / "python.exe"  # Windows
    TRACK_SCRIPT = AI_ROOT / "scripts" / "track_video.py"
    OUTPUT_ROOT = AI_ROOT / "outputs" / "match_tracking"
    
    # For Linux/Mac deployment:
    # AI_VENV_PYTHON = AI_ROOT / "venv" / "bin" / "python"
    
    @classmethod
    def get_output_dir(cls, match_id: int) -> Path:
        """Get output directory for a match."""
        output_dir = cls.OUTPUT_ROOT / f"match_{match_id}"
        output_dir.mkdir(parents=True, exist_ok=True)
        return output_dir
    
    @classmethod
    def run_tracking(
        cls,
        video_path: str,
        match_id: int,
        progress_callback: Optional[Callable[[int, str], None]] = None,
        write_video: bool = False
    ) -> Dict[str, Any]:
        """
        Run player tracking on a video file.
        
        Args:
            video_path: Path to the video file
            match_id: Match ID for organizing outputs
            progress_callback: Optional callback(progress_pct, status_msg)
            write_video: Whether to generate annotated output video
            
        Returns:
            dict with tracking results and stats
        """
        video_path = Path(video_path)
        if not video_path.exists():
            raise FileNotFoundError(f"Video not found: {video_path}")
        
        output_dir = cls.get_output_dir(match_id)
        
        # Check AI venv exists
        if not cls.AI_VENV_PYTHON.exists():
            # Try alternative paths
            alt_paths = [
                cls.AI_ROOT / "venv" / "bin" / "python",  # Linux/Mac
                cls.AI_ROOT / "venv" / "bin" / "python3",
            ]
            for alt in alt_paths:
                if alt.exists():
                    cls.AI_VENV_PYTHON = alt
                    break
            else:
                raise RuntimeError(f"AI Python venv not found at {cls.AI_VENV_PYTHON}")
        
        # Build command
        cmd = [
            str(cls.AI_VENV_PYTHON),
            str(cls.TRACK_SCRIPT),
            "--video", str(video_path),
            "--output", str(output_dir),
        ]
        
        if write_video:
            cmd.append("--write-video")
        
        logger.info(f"Running tracking: {' '.join(cmd)}")
        
        if progress_callback:
            progress_callback(0, "Starting tracking pipeline...")
        
        try:
            # Run subprocess
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                cwd=str(cls.AI_ROOT),
                timeout=3600  # 1 hour max
            )
            
            if result.returncode != 0:
                logger.error(f"Tracking failed: {result.stderr}")
                raise RuntimeError(f"Tracking failed: {result.stderr[:500]}")
            
            # Parse output for progress (if streaming needed, use Popen instead)
            logger.info(f"Tracking output: {result.stdout[-500:]}")
            
            # Load results
            summary_path = output_dir / f"{video_path.stem}_summary.json"
            tracks_path = output_dir / f"{video_path.stem}_tracks.txt"
            
            if not summary_path.exists():
                raise RuntimeError("Tracking completed but summary file not found")
            
            with open(summary_path, 'r') as f:
                summary = json.load(f)
            
            if progress_callback:
                progress_callback(100, "Tracking complete!")
            
            return {
                'success': True,
                'summary': summary,
                'tracks_file': str(tracks_path),
                'summary_file': str(summary_path),
                'output_dir': str(output_dir)
            }
            
        except subprocess.TimeoutExpired:
            logger.error("Tracking timed out")
            raise RuntimeError("Tracking timed out after 1 hour")
        except Exception as e:
            logger.exception("Tracking error")
            raise
    
    @classmethod
    def run_tracking_async(
        cls,
        video_path: str,
        match_id: int,
        job_id: int,
        on_complete: Optional[Callable[[Dict[str, Any]], None]] = None,
        on_error: Optional[Callable[[str], None]] = None,
        write_video: bool = False
    ) -> threading.Thread:
        """
        Run tracking in a background thread.
        
        For production, use Celery tasks instead (see tasks.py).
        """
        def _run():
            try:
                result = cls.run_tracking(
                    video_path=video_path,
                    match_id=match_id,
                    write_video=write_video
                )
                if on_complete:
                    on_complete(result)
            except Exception as e:
                if on_error:
                    on_error(str(e))
        
        thread = threading.Thread(target=_run, daemon=True)
        thread.start()
        return thread
    
    @classmethod
    def extract_player_stats(cls, summary: Dict[str, Any], match_id: int) -> list:
        """
        Extract player statistics from tracking summary.
        
        Args:
            summary: Tracking summary dict from run_tracking
            match_id: Match ID
            
        Returns:
            List of player stat dicts ready for database insertion
        """
        track_stats = summary.get('tracks', [])
        video_fps = summary.get('video_fps', 30)
        total_frames = summary.get('total_frames', 0)
        
        player_stats = []
        
        for track in track_stats:
            # Each track represents a detected player
            # Track ID will need to be mapped to actual Player ID later
            stat = {
                'track_id': track['track_id'],
                'match_id': match_id,
                'minutes_played': track.get('duration_sec', 0) / 60.0,
                'distance_m': track.get('distance_m', 0),
                'avg_speed_mps': track.get('avg_speed_mps', 0),
                'max_speed_mps': track.get('max_speed_mps', 0),
                'sprints': track.get('sprints', 0),
                'first_frame': track.get('first_frame', 0),
                'last_frame': track.get('last_frame', 0),
                'frame_count': track.get('frame_count', 0),
            }
            player_stats.append(stat)
        
        # Sort by distance (most active players first)
        player_stats.sort(key=lambda x: x['distance_m'], reverse=True)
        
        return player_stats
    
    @classmethod
    def get_tracking_status(cls, match_id: int) -> Dict[str, Any]:
        """Check if tracking results exist for a match."""
        output_dir = cls.get_output_dir(match_id)
        
        # Look for any summary files
        summaries = list(output_dir.glob("*_summary.json"))
        tracks = list(output_dir.glob("*_tracks.txt"))
        
        if summaries:
            latest = max(summaries, key=lambda p: p.stat().st_mtime)
            with open(latest, 'r') as f:
                summary = json.load(f)
            
            return {
                'has_results': True,
                'summary_file': str(latest),
                'tracks_file': str(tracks[0]) if tracks else None,
                'total_tracks': summary.get('total_tracks', 0),
                'processing_time_sec': summary.get('processing_time_sec', 0),
                'timestamp': summary.get('timestamp', '')
            }
        
        return {
            'has_results': False,
            'summary_file': None,
            'tracks_file': None
        }
