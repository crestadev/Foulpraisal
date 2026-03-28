"""
Safe media-file and directory deletion utilities.

Every helper is idempotent and swallows exceptions so that a failed
cleanup never prevents a database record from being deleted.
"""
import logging
import os
import shutil

from django.conf import settings

logger = logging.getLogger(__name__)


def delete_file_field(instance, field_name: str) -> bool:
    """Delete the backing file of a Django FileField/ImageField.

    Returns True if the file was removed, False otherwise.
    """
    field = getattr(instance, field_name, None)
    if not field or not field.name:
        return False
    try:
        storage = field.storage
        name = field.name
        if storage.exists(name):
            storage.delete(name)
            logger.info("Deleted file-field file: %s", name)
            return True
    except Exception as exc:
        logger.warning("Could not delete file %s.%s (%s): %s",
                       type(instance).__name__, field_name, field.name, exc)
    return False


def delete_directory(path: str) -> bool:
    """Recursively delete a directory if it exists and lives under MEDIA_ROOT.

    The ``MEDIA_ROOT`` check prevents accidental deletion of unrelated
    directories when a model stores an absolute path.

    Returns True if the directory was removed, False otherwise.
    """
    if not path:
        return False
    abs_path = os.path.abspath(path)
    media_root = os.path.abspath(str(settings.MEDIA_ROOT))

    # Safety: refuse to delete anything outside MEDIA_ROOT
    if not abs_path.startswith(media_root + os.sep) and abs_path != media_root:
        logger.warning("Refusing to delete directory outside MEDIA_ROOT: %s", abs_path)
        return False

    if not os.path.isdir(abs_path):
        return False

    try:
        shutil.rmtree(abs_path, ignore_errors=False)
        logger.info("Deleted directory: %s", abs_path)

        # Walk upward and delete empty parent dirs up to MEDIA_ROOT
        parent = os.path.dirname(abs_path)
        while parent != media_root and parent.startswith(media_root + os.sep):
            if os.path.isdir(parent) and not os.listdir(parent):
                os.rmdir(parent)
                logger.info("Removed empty parent directory: %s", parent)
                parent = os.path.dirname(parent)
            else:
                break
        return True
    except Exception as exc:
        logger.warning("Could not delete directory %s: %s", abs_path, exc)
    return False
