# core/services/media_service.py
"""
Media service for handling video files and uploads.
"""
import os
import uuid
import logging
from pathlib import Path
from django.conf import settings
from django.core.files.base import ContentFile
import requests

logger = logging.getLogger(__name__)


class MediaService:
    """Service for media file operations."""

    ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"}
    MAX_FILE_SIZE_MB = 500  # Maximum file size in MB

    @staticmethod
    def validate_video_file(file):
        """
        Validate uploaded video file.
        
        Args:
            file: Uploaded file object
            
        Returns:
            tuple: (is_valid, error_message)
        """
        if not file:
            return False, "No file provided"

        # Check extension
        ext = Path(file.name).suffix.lower()
        if ext not in MediaService.ALLOWED_VIDEO_EXTENSIONS:
            return False, f"Invalid file type. Allowed: {', '.join(MediaService.ALLOWED_VIDEO_EXTENSIONS)}"

        # Check file size
        max_size = MediaService.MAX_FILE_SIZE_MB * 1024 * 1024
        if file.size > max_size:
            return False, f"File too large. Maximum size: {MediaService.MAX_FILE_SIZE_MB}MB"

        return True, None

    @staticmethod
    def generate_unique_filename(original_filename):
        """
        Generate a unique filename preserving the original extension.
        
        Args:
            original_filename: Original file name
            
        Returns:
            str: Unique filename
        """
        ext = Path(original_filename).suffix.lower()
        unique_id = uuid.uuid4().hex[:12]
        return f"{unique_id}{ext}"

    @staticmethod
    def get_upload_path(match_id, filename):
        """
        Get the upload path for a media file.
        
        Args:
            match_id: Match ID
            filename: File name
            
        Returns:
            str: Upload path
        """
        return f"match_videos/{match_id}/{filename}"

    @staticmethod
    def import_from_url(url, match, label=None):
        """
        Import media from external URL.
        
        Args:
            url: External video URL
            match: Match instance
            label: Optional label for the media
            
        Returns:
            tuple: (success, result_or_error)
        """
        from core.models import MatchMedia  # Import here to avoid circular imports
        
        try:
            # Validate URL
            if not url.startswith(("http://", "https://")):
                return False, "Invalid URL format"

            # Try to get file info from URL
            response = requests.head(url, timeout=10, allow_redirects=True)
            if response.status_code != 200:
                return False, f"Could not access URL (status: {response.status_code})"

            # Get content type
            content_type = response.headers.get("content-type", "")
            if not content_type.startswith("video/"):
                # Still allow if it's a known video extension
                parsed_ext = Path(url.split("?")[0]).suffix.lower()
                if parsed_ext not in MediaService.ALLOWED_VIDEO_EXTENSIONS:
                    return False, "URL does not appear to be a video file"

            # Create media record with external URL
            media = MatchMedia.objects.create(
                match=match,
                label=label or "Imported Video",
                external_url=url,
                original_filename=Path(url.split("?")[0]).name,
                upload_status="EXTERNAL",
            )

            return True, media

        except requests.RequestException as e:
            logger.error(f"Failed to import media from URL: {e}")
            return False, f"Failed to access URL: {str(e)}"
        except Exception as e:
            logger.error(f"Unexpected error importing media: {e}")
            return False, f"Import failed: {str(e)}"

    @staticmethod
    def get_video_duration_ms(file_path):
        """
        Get video duration in milliseconds.
        
        Args:
            file_path: Path to video file
            
        Returns:
            int or None: Duration in milliseconds
        """
        try:
            # Try using ffprobe if available
            import subprocess
            result = subprocess.run(
                [
                    "ffprobe",
                    "-v", "error",
                    "-show_entries", "format=duration",
                    "-of", "default=noprint_wrappers=1:nokey=1",
                    str(file_path)
                ],
                capture_output=True,
                text=True,
                timeout=30
            )
            if result.returncode == 0:
                duration_seconds = float(result.stdout.strip())
                return int(duration_seconds * 1000)
        except Exception as e:
            logger.warning(f"Could not get video duration: {e}")
        
        return None

    @staticmethod
    def delete_media_files(media):
        """
        Delete media files from storage.
        
        Args:
            media: MatchMedia instance
        """
        try:
            if media.file:
                if os.path.exists(media.file.path):
                    os.remove(media.file.path)
                    logger.info(f"Deleted media file: {media.file.path}")
        except Exception as e:
            logger.error(f"Failed to delete media file: {e}")
