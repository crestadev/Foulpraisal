"""
Management command: cleanup_orphaned_media
==========================================
Scans all media directories and compares files on disk to file references
in the database.  Files that exist on disk but are NOT referenced by any
live database record are reported (dry-run) or deleted.

Usage:
  python manage.py cleanup_orphaned_media              # dry run
  python manage.py cleanup_orphaned_media --delete     # actually remove
"""
import os

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.accounts.models import User
from apps.analysis.models import AnalysisJob, FoulReviewJob, FoulCandidate, MatchFoulIncident
from apps.live_mode.models import LiveSession, LiveIncident
from apps.matches.models import Match, Team
from apps.organizations.models import Organization, OrganizationVerificationRequest
from apps.subscriptions.models import Invoice


class Command(BaseCommand):
    help = "Find and optionally delete orphaned media files not referenced by any DB record."

    def add_arguments(self, parser):
        parser.add_argument(
            "--delete",
            action="store_true",
            help="Actually delete orphaned files (default is dry-run).",
        )

    def handle(self, *args, **options):
        delete = options["delete"]
        media_root = os.path.abspath(str(settings.MEDIA_ROOT))

        if not os.path.isdir(media_root):
            self.stderr.write(f"MEDIA_ROOT does not exist: {media_root}")
            return

        mode = "DELETE" if delete else "DRY-RUN"
        self.stdout.write(f"\n{'='*60}")
        self.stdout.write(f"  Orphaned Media Cleanup  [{mode}]")
        self.stdout.write(f"  MEDIA_ROOT: {media_root}")
        self.stdout.write(f"{'='*60}\n")

        # Collect all referenced paths from the database
        referenced = self._collect_referenced_paths(media_root)
        self.stdout.write(f"DB-referenced files: {len(referenced)}\n")

        # Walk the media directory
        orphans = []
        total_disk = 0
        orphan_bytes = 0

        for dirpath, _dirnames, filenames in os.walk(media_root):
            for fname in filenames:
                full_path = os.path.join(dirpath, fname)
                total_disk += 1
                # Normalise for comparison
                norm = os.path.normpath(full_path).lower()
                if norm not in referenced:
                    size = os.path.getsize(full_path) if os.path.exists(full_path) else 0
                    orphans.append((full_path, size))
                    orphan_bytes += size

        self.stdout.write(f"Total files on disk: {total_disk}")
        self.stdout.write(f"Orphaned files:      {len(orphans)}")
        self.stdout.write(f"Orphaned size:       {self._human_size(orphan_bytes)}\n")

        if not orphans and not delete:
            self.stdout.write(self.style.SUCCESS("No orphans found. Media is clean."))
            return

        if not orphans and delete:
            # Still clean up empty directories even when no orphan files remain
            empty_removed = self._cleanup_empty_dirs(media_root)
            if empty_removed:
                self.stdout.write(f"Removed {empty_removed} empty directories.")
            self.stdout.write(self.style.SUCCESS("No orphan files. Media is clean."))
            return

        # List orphans
        for path, size in sorted(orphans):
            rel = os.path.relpath(path, media_root)
            self.stdout.write(f"  {'[DEL]' if delete else '[   ]'} {rel}  ({self._human_size(size)})")

        if delete:
            removed = 0
            for path, _ in orphans:
                try:
                    os.remove(path)
                    removed += 1
                except Exception as exc:
                    self.stderr.write(f"  Failed to remove {path}: {exc}")

            # Remove empty directories left behind
            empty_removed = self._cleanup_empty_dirs(media_root)

            self.stdout.write(f"\nRemoved {removed}/{len(orphans)} orphaned files.")
            if empty_removed:
                self.stdout.write(f"Removed {empty_removed} empty directories.")
            self.stdout.write(self.style.SUCCESS("Cleanup complete."))
        else:
            self.stdout.write(
                f"\nRe-run with --delete to remove these {len(orphans)} files "
                f"({self._human_size(orphan_bytes)})."
            )

    def _collect_referenced_paths(self, media_root: str) -> set:
        """Build a set of normalised absolute paths referenced by the DB."""
        paths = set()

        def _add(rel_or_abs: str):
            if not rel_or_abs:
                return
            if os.path.isabs(rel_or_abs):
                paths.add(os.path.normpath(rel_or_abs).lower())
            else:
                paths.add(os.path.normpath(os.path.join(media_root, rel_or_abs)).lower())

        # ── User profile pictures ──
        for name in User.objects.exclude(profile_picture="").values_list("profile_picture", flat=True):
            _add(name)

        # ── Team logos ──
        for name in Team.objects.exclude(logo="").values_list("logo", flat=True):
            _add(name)

        # ── Organization logos ──
        for name in Organization.objects.exclude(logo="").values_list("logo", flat=True):
            _add(name)

        # ── Verification documents ──
        for name in OrganizationVerificationRequest.objects.exclude(
            proof_document=""
        ).values_list("proof_document", flat=True):
            _add(name)

        # ── Match videos ──
        for name in Match.objects.exclude(video="").values_list("video", flat=True):
            _add(name)

        # ── Live session recordings ──
        for name in LiveSession.objects.exclude(
            full_recording_file=""
        ).values_list("full_recording_file", flat=True):
            _add(name)

        # ── Live incident clips ──
        for name in LiveIncident.objects.exclude(
            clip_file=""
        ).values_list("clip_file", flat=True):
            _add(name)

        # ── AnalysisJob result videos and posters ──
        for rv, rp in AnalysisJob.objects.values_list("result_video", "result_video_poster"):
            _add(rv)
            _add(rp)

        # ── MatchFoulIncident clips ──
        for name in MatchFoulIncident.objects.exclude(
            clip_file=""
        ).values_list("clip_file", flat=True):
            _add(name)

        # ── Invoice PDFs ──
        for name in Invoice.objects.exclude(pdf_file="").values_list("pdf_file", flat=True):
            _add(name)

        # ── FoulReviewJob clips directories → mark all files inside ──
        for clips_dir in FoulReviewJob.objects.exclude(clips_dir="").values_list("clips_dir", flat=True):
            if clips_dir and os.path.isdir(clips_dir):
                for dirpath, _, filenames in os.walk(clips_dir):
                    for fname in filenames:
                        paths.add(os.path.normpath(os.path.join(dirpath, fname)).lower())

        # ── FoulCandidate clip_path (may be relative to clips_dir or absolute) ──
        for clip_path, job_clips_dir in FoulCandidate.objects.exclude(
            clip_path=""
        ).values_list("clip_path", "foul_review_job__clips_dir"):
            if clip_path:
                if os.path.isabs(clip_path):
                    _add(clip_path)
                elif job_clips_dir:
                    _add(os.path.join(job_clips_dir, clip_path))
                else:
                    _add(clip_path)

        # ── Calibration frames (no direct FK, keep all) ──
        cal_dir = os.path.join(media_root, "calibration_frames")
        if os.path.isdir(cal_dir):
            for dirpath, _, filenames in os.walk(cal_dir):
                for fname in filenames:
                    paths.add(os.path.normpath(os.path.join(dirpath, fname)).lower())

        return paths

    @staticmethod
    def _cleanup_empty_dirs(media_root: str) -> int:
        """Remove empty directories under media_root (bottom-up). Returns count."""
        removed = 0
        for dirpath, _dirnames, _filenames in os.walk(media_root, topdown=False):
            if dirpath == media_root:
                continue
            # Check actual contents (os.walk snapshot may be stale)
            try:
                if not os.listdir(dirpath):
                    os.rmdir(dirpath)
                    removed += 1
            except OSError:
                pass
        return removed

    @staticmethod
    def _human_size(n: int) -> str:
        for unit in ("B", "KB", "MB", "GB"):
            if abs(n) < 1024:
                return f"{n:.1f} {unit}"
            n /= 1024
        return f"{n:.1f} TB"
