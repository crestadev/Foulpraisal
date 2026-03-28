"""
Input validators for live mode.
"""
from rest_framework import serializers


def validate_webm_upload(file_obj):
    """Validate uploaded media segments — reject zero-byte and oversized files."""
    if file_obj.size == 0:
        raise serializers.ValidationError("Segment file is empty (0 bytes).")
    max_size = 50 * 1024 * 1024  # 50 MB per segment upload
    if file_obj.size > max_size:
        raise serializers.ValidationError(
            f"Segment too large ({file_obj.size} bytes). Max: {max_size} bytes."
        )
