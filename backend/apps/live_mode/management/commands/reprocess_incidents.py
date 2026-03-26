"""
Reprocess failed or corrupted live-mode incidents.

Use after installing ffmpeg to re-assemble incidents that previously
failed due to missing ffmpeg (fallback_append / failed status).
"""
import os
import shutil

from django.core.management.base import BaseCommand

from apps.live_mode.models import LiveIncident
from apps.live_mode.services.incident_service import _process_incident
from apps.live_mode.utils.ffmpeg_utils import find_ffmpeg
from apps.live_mode.utils.media_paths import incident_segments_dir


class Command(BaseCommand):
    help = "Reprocess failed or fallback-corrupted live incidents with ffmpeg."

    def add_arguments(self, parser):
        parser.add_argument(
            "--incident-ids", nargs="*", type=int,
            help="Specific incident IDs to reprocess. Default: all eligible.",
        )
        parser.add_argument(
            "--dry-run", action="store_true",
            help="List eligible incidents without processing.",
        )

    def handle(self, *args, **options):
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            self.stderr.write(self.style.ERROR(
                "ffmpeg not found. Install ffmpeg before running this command."
            ))
            return

        self.stdout.write(f"ffmpeg resolved: {ffmpeg}")

        # Find eligible incidents
        qs = LiveIncident.objects.filter(
            status__in=["failed"],
        ) | LiveIncident.objects.filter(
            clip_assembly_mode="fallback_append",
        )

        if options["incident_ids"]:
            qs = qs.filter(pk__in=options["incident_ids"])

        incidents = list(qs.order_by("pk"))

        if not incidents:
            self.stdout.write(self.style.SUCCESS("No incidents need reprocessing."))
            return

        self.stdout.write(f"Found {len(incidents)} incident(s) to reprocess:")
        for inc in incidents:
            seg_dir = incident_segments_dir(inc.session_id, inc.pk)
            has_segments = os.path.isdir(seg_dir) and bool(os.listdir(seg_dir))
            self.stdout.write(
                f"  #{inc.pk}: status={inc.status}, assembly={inc.clip_assembly_mode}, "
                f"segments_on_disk={has_segments}"
            )

        if options["dry_run"]:
            self.stdout.write(self.style.WARNING("Dry run — no changes made."))
            return

        success = 0
        skipped = 0
        failed = 0

        for inc in incidents:
            seg_dir = incident_segments_dir(inc.session_id, inc.pk)
            if not os.path.isdir(seg_dir):
                self.stdout.write(self.style.WARNING(
                    f"  #{inc.pk}: SKIPPED — no segments directory"
                ))
                skipped += 1
                continue

            seg_paths = sorted([
                os.path.join(seg_dir, f)
                for f in os.listdir(seg_dir)
                if f.endswith((".webm", ".mp4", ".mkv"))
            ])

            if not seg_paths:
                self.stdout.write(self.style.WARNING(
                    f"  #{inc.pk}: SKIPPED — no segment files in {seg_dir}"
                ))
                skipped += 1
                continue

            # Delete old corrupted clip if it exists
            if inc.clip_path:
                from django.conf import settings
                old_clip = os.path.join(str(settings.MEDIA_ROOT), inc.clip_path)
                if os.path.isfile(old_clip):
                    os.remove(old_clip)

            # Reset status for reprocessing
            inc.status = "uploading"
            inc.processing_error = ""
            inc.clip_assembly_mode = ""
            inc.save(update_fields=[
                "status", "processing_error", "clip_assembly_mode", "updated_at",
            ])

            self.stdout.write(f"  #{inc.pk}: reprocessing {len(seg_paths)} segments...")

            try:
                _process_incident(inc.pk, seg_paths)
                inc.refresh_from_db()
                if inc.status == "ready":
                    self.stdout.write(self.style.SUCCESS(
                        f"  #{inc.pk}: OK — {inc.clip_assembly_mode}, "
                        f"duration={inc.actual_clip_duration_seconds}s"
                    ))
                    success += 1
                else:
                    self.stdout.write(self.style.ERROR(
                        f"  #{inc.pk}: ended with status={inc.status}: "
                        f"{inc.processing_error}"
                    ))
                    failed += 1
            except Exception as e:
                self.stdout.write(self.style.ERROR(
                    f"  #{inc.pk}: EXCEPTION — {e}"
                ))
                failed += 1

        self.stdout.write(
            f"\nDone: {success} succeeded, {skipped} skipped, {failed} failed"
        )
