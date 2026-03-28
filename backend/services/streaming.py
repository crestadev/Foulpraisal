"""
Byte-range streaming view for media files.

Supports HTTP Range headers so browsers can seek within videos
without downloading the entire file first.
"""
import logging
import mimetypes
import os
import re
from email.utils import formatdate

from django.conf import settings
from django.http import FileResponse, HttpResponse, HttpResponseNotFound
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny

logger = logging.getLogger(__name__)

# 1 MB chunks for streaming
CHUNK_SIZE = 1024 * 1024


@api_view(["GET"])
@permission_classes([AllowAny])
def stream_media(request, filepath):
    """
    Serve a media file with HTTP Range support for efficient video streaming.
    Only files under MEDIA_ROOT are served.
    """
    # Resolve and validate the path is within MEDIA_ROOT
    media_root = str(settings.MEDIA_ROOT)
    full_path = os.path.normpath(os.path.join(media_root, filepath))

    if not full_path.startswith(os.path.normpath(media_root)):
        return HttpResponseNotFound("Not found")

    if not os.path.isfile(full_path):
        return HttpResponseNotFound("Not found")

    file_size = os.path.getsize(full_path)
    file_mtime = os.path.getmtime(full_path)
    content_type, _ = mimetypes.guess_type(full_path)
    content_type = content_type or "application/octet-stream"

    range_header = request.META.get("HTTP_RANGE", "")

    if range_header:
        # Parse Range: bytes=start-end
        match = re.match(r"bytes=(\d+)-(\d*)", range_header)
        if match:
            start = int(match.group(1))
            end = int(match.group(2)) if match.group(2) else file_size - 1
            end = min(end, file_size - 1)

            if start >= file_size or start > end:
                resp = HttpResponse(status=416)
                resp["Content-Range"] = f"bytes */{file_size}"
                return resp

            length = end - start + 1
            resp = HttpResponse(
                _read_range(full_path, start, length),
                status=206,
                content_type=content_type,
            )
            resp["Content-Range"] = f"bytes {start}-{end}/{file_size}"
            resp["Content-Length"] = length
            resp["Accept-Ranges"] = "bytes"
            resp["Cache-Control"] = "no-store, max-age=0"
            resp["Pragma"] = "no-cache"
            resp["Expires"] = "0"
            resp["Last-Modified"] = formatdate(file_mtime, usegmt=True)
            logger.info(
                "[media] 206 %s range=%s size=%d type=%s",
                full_path, range_header, file_size, content_type,
            )
            return resp

    # No Range header — serve full file with Accept-Ranges advertised
    response = FileResponse(open(full_path, "rb"), content_type=content_type)
    response["Content-Length"] = file_size
    response["Accept-Ranges"] = "bytes"
    response["Cache-Control"] = "no-store, max-age=0"
    response["Pragma"] = "no-cache"
    response["Expires"] = "0"
    response["Last-Modified"] = formatdate(file_mtime, usegmt=True)
    logger.info("[media] 200 %s size=%d type=%s", full_path, file_size, content_type)
    return response


def _read_range(path, start, length):
    """Generator that yields chunks from a file starting at byte offset."""
    with open(path, "rb") as f:
        f.seek(start)
        remaining = length
        while remaining > 0:
            chunk = f.read(min(CHUNK_SIZE, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk
