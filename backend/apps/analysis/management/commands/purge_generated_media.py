"""
Management command: purge_generated_media
=========================================
Deletes all generated / derived media files under MEDIA_ROOT.

This is designed for the "full reset" use case where the database has been
dropped and all media files are orphans by definition.

Folders classified as **generated** (always deleted):
    analysis_videos/    – AI analysis output videos + posters
    foul_reviews/       – Foul pipeline extracted clips
    live_sessions/      – Full recordings, incident clips, trim clips
    calibration_frames/ – Cached pitch calibration snapshots
    match_foul_clips/   – Imported foul incident clips

Folders classified as **user-uploaded** (deleted only with --all):
    match_videos/       – Uploaded match video files
    verification_docs/  – Org verification proof documents
    invoices/           – Generated invoice PDFs

Folders classified as **identity / persistent** (never deleted):
    profile_pictures/
    team_logos/
    org_logos/

Usage
-----
    python manage.py purge_generated_media               # dry-run
    python manage.py purge_generated_media --yes          # delete generated only
    python manage.py purge_generated_media --yes --all    # delete generated + user-uploaded
"""
import os
import shutil

from django.conf import settings
from django.core.management.base import BaseCommand


# Folders containing AI / pipeline / processing outputs
GENERATED_DIRS = [
    "analysis_videos",
    "foul_reviews",
    "live_sessions",
    "calibration_frames",
    "match_foul_clips",
]

# Folders containing user-uploaded content tied to DB records
USER_UPLOADED_DIRS = [
    "match_videos",
    "verification_docs",
    "invoices",
]

# Folders that are NOT touched (user identity assets)
PERSISTENT_DIRS = [
    "profile_pictures",
    "team_logos",
    "org_logos",
]


class Command(BaseCommand):
    help = (
        "Purge generated media files from MEDIA_ROOT. "
        "Use --all to also remove user-uploaded media (match videos, invoices, etc.)."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--yes",
            action="store_true",
            help="Actually delete files. Without this flag the command is a dry-run.",
        )
        parser.add_argument(
            "--all",
            action="store_true",
            help="Also purge user-uploaded media (match_videos, invoices, verification_docs).",
        )

    def handle(self, *args, **options):
        confirm = options["yes"]
        include_uploads = options["all"]
        media_root = os.path.abspath(str(settings.MEDIA_ROOT))

        if not os.path.isdir(media_root):
            self.stderr.write(f"MEDIA_ROOT does not exist: {media_root}")
            return

        mode = "DELETE" if confirm else "DRY-RUN"
        self.stdout.write(f"\n{'='*60}")
        self.stdout.write(f"  Purge Generated Media  [{mode}]")
        self.stdout.write(f"  MEDIA_ROOT: {media_root}")
        self.stdout.write(f"{'='*60}\n")

        targets = list(GENERATED_DIRS)
        if include_uploads:
            targets.extend(USER_UPLOADED_DIRS)

        total_files = 0
        total_bytes = 0
        purged_dirs = []

        for dirname in sorted(targets):
            dirpath = os.path.join(media_root, dirname)
            if not os.path.isdir(dirpath):
                self.stdout.write(f"  [SKIP] {dirname}/  (not found)")
                continue

            file_count, byte_count = self._dir_stats(dirpath)
            total_files += file_count
            total_bytes += byte_count
            tag = "[DEL]" if confirm else "[   ]"
            self.stdout.write(
                f"  {tag} {dirname}/  "
                f"({file_count} files, {self._human_size(byte_count)})"
            )

            if confirm:
                shutil.rmtree(dirpath, ignore_errors=True)
                purged_dirs.append(dirname)

        # Report persistent dirs
        self.stdout.write("")
        for dirname in PERSISTENT_DIRS:
            dirpath = os.path.join(media_root, dirname)
            if os.path.isdir(dirpath):
                fc, bc = self._dir_stats(dirpath)
                self.stdout.write(
                    f"  [KEEP] {dirname}/  ({fc} files, {self._human_size(bc)})"
                )

        if not include_uploads:
            for dirname in USER_UPLOADED_DIRS:
                dirpath = os.path.join(media_root, dirname)
                if os.path.isdir(dirpath):
                    fc, bc = self._dir_stats(dirpath)
                    self.stdout.write(
                        f"  [KEEP] {dirname}/  ({fc} files, {self._human_size(bc)})  "
                        f"[use --all to include]"
                    )

        self.stdout.write(f"\nTotal targeted: {total_files} files, {self._human_size(total_bytes)}")

        if confirm:
            self.stdout.write(
                self.style.SUCCESS(f"Purged {len(purged_dirs)} directories: {', '.join(purged_dirs)}")
            )
        else:
            self.stdout.write(
                f"\nRe-run with --yes to delete. Add --all to include user-uploaded media."
            )

    @staticmethod
    def _dir_stats(dirpath: str) -> tuple:
        """Return (file_count, total_bytes) for a directory tree."""
        files = 0
        size = 0
        for dp, _, fnames in os.walk(dirpath):
            for f in fnames:
                fp = os.path.join(dp, f)
                files += 1
                try:
                    size += os.path.getsize(fp)
                except OSError:
                    pass
        return files, size

    @staticmethod
    def _human_size(n: int) -> str:
        for unit in ("B", "KB", "MB", "GB"):
            if abs(n) < 1024:
                return f"{n:.1f} {unit}"
            n /= 1024
        return f"{n:.1f} TB"
