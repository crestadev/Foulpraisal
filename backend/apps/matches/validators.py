import os

from django.core.exceptions import ValidationError


ALLOWED_VIDEO_EXTENSIONS = {
    ".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v", ".wmv", ".flv",
}
ALLOWED_VIDEO_CONTENT_TYPES = {
    "video/mp4", "video/quicktime", "video/x-msvideo", "video/x-matroska",
    "video/webm", "video/x-m4v", "video/x-ms-wmv", "video/x-flv",
    "application/octet-stream",          # browsers sometimes send this
}
MAX_VIDEO_SIZE = 5 * 1024 * 1024 * 1024  # 5 GB


def validate_video_file(file):
    """Validate uploaded video: extension, content type, and size."""
    ext = os.path.splitext(file.name)[1].lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise ValidationError(
            f"Unsupported file type '{ext}'. "
            f"Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}."
        )

    content_type = getattr(file, "content_type", "") or ""
    if content_type and content_type not in ALLOWED_VIDEO_CONTENT_TYPES:
        raise ValidationError(
            f"Invalid content type '{content_type}'. Only video files are accepted."
        )

    if file.size and file.size > MAX_VIDEO_SIZE:
        limit_gb = MAX_VIDEO_SIZE / (1024 ** 3)
        raise ValidationError(
            f"File too large ({file.size / (1024 ** 3):.1f} GB). Maximum is {limit_gb:.0f} GB."
        )
