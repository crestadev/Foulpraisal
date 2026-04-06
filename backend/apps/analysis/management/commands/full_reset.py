"""
Management command: full_reset
==============================
Performs a complete fresh-start reset of the development environment:

    1.  Drop and recreate the MySQL database
    2.  Purge generated media files
    3.  Remove old migration files (keeps __init__.py)
    4.  Generate fresh migrations
    5.  Apply migrations from zero
    6.  Seed RBAC roles, permissions, subscription plans

Usage:
    python manage.py full_reset              # interactive confirmation
    python manage.py full_reset --yes        # skip confirmation
    python manage.py full_reset --yes --all  # also purge user-uploaded media
"""
import os
import shutil
import subprocess
import sys

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand


# Apps with migrations under apps/
APP_LABELS = [
    "accounts",
    "analysis",
    "communications",
    "contact",
    "invitations",
    "live_mode",
    "matches",
    "organizations",
    "owner_portal",
    "roles_permissions",
    "subscriptions",
]

# Generated media directories — always purged
GENERATED_DIRS = [
    "analysis_videos",
    "foul_reviews",
    "live_sessions",
    "calibration_frames",
    "match_foul_clips",
]

# User-uploaded media — purged only with --all
USER_UPLOADED_DIRS = [
    "match_videos",
    "verification_docs",
    "invoices",
]


class Command(BaseCommand):
    help = "Full development reset: drop DB, purge media, remake migrations, seed data."

    def add_arguments(self, parser):
        parser.add_argument(
            "--yes",
            action="store_true",
            help="Skip the interactive confirmation prompt.",
        )
        parser.add_argument(
            "--all",
            action="store_true",
            help="Also purge user-uploaded media (match_videos, invoices, etc.).",
        )

    def handle(self, *args, **options):
        confirm = options["yes"]
        purge_all = options["all"]

        if not confirm:
            self.stdout.write(self.style.WARNING(
                "\n  ⚠  This will DESTROY the database, remove migrations, and purge media.\n"
                "     This is intended for development resets only.\n"
            ))
            answer = input("  Type 'yes' to proceed: ").strip().lower()
            if answer != "yes":
                self.stdout.write("Aborted.")
                return

        db_conf = settings.DATABASES["default"]
        db_name = db_conf["NAME"]
        db_user = db_conf.get("USER", "root")
        db_pass = db_conf.get("PASSWORD", "")
        db_host = db_conf.get("HOST", "localhost")
        db_port = db_conf.get("PORT", "3306")

        self._header("1/6  Drop and recreate database")
        self._reset_database(db_name, db_user, db_pass, db_host, db_port)

        self._header("2/6  Purge generated media")
        self._purge_media(purge_all)

        self._header("3/6  Remove old migration files")
        self._clean_migrations()

        self._header("4/6  Generate fresh migrations")
        call_command("makemigrations", *APP_LABELS, verbosity=1)

        self._header("5/6  Apply migrations")
        call_command("migrate", verbosity=1)

        self._header("6/6  Seed RBAC data")
        call_command("seed_rbac", verbosity=1)

        self.stdout.write(f"\n{'='*60}")
        self.stdout.write(self.style.SUCCESS("  ✓  Full reset complete. Fresh start ready."))
        self.stdout.write(f"{'='*60}\n")

    # ── Internal helpers ─────────────────────────────────────────

    def _header(self, title: str):
        self.stdout.write(f"\n{'─'*60}")
        self.stdout.write(f"  {title}")
        self.stdout.write(f"{'─'*60}")

    def _reset_database(self, name, user, password, host, port):
        """Drop and recreate the MySQL database."""
        mysql_cmd = ["mysql", f"-u{user}", f"-h{host}", f"-P{port}"]
        if password:
            mysql_cmd.append(f"-p{password}")

        sql = (
            f"DROP DATABASE IF EXISTS `{name}`;\n"
            f"CREATE DATABASE `{name}` "
            f"CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
        )

        try:
            result = subprocess.run(
                mysql_cmd,
                input=sql,
                capture_output=True,
                text=True,
                timeout=30,
            )
            if result.returncode != 0:
                stderr = result.stderr.strip()
                self.stderr.write(f"  MySQL error: {stderr}")
                self.stderr.write(
                    "  Falling back: trying via Django connection..."
                )
                self._reset_database_django(name)
            else:
                self.stdout.write(f"  Dropped and recreated database '{name}'")
        except FileNotFoundError:
            self.stdout.write("  mysql CLI not in PATH, using Django connection...")
            self._reset_database_django(name)

    def _reset_database_django(self, db_name):
        """Fallback: use Django's database connection to drop/recreate."""
        from django.db import connection
        with connection.cursor() as cursor:
            cursor.execute(f"DROP DATABASE IF EXISTS `{db_name}`")
            cursor.execute(
                f"CREATE DATABASE `{db_name}` "
                f"CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
            cursor.execute(f"USE `{db_name}`")
        self.stdout.write(f"  Dropped and recreated database '{db_name}' (via Django)")

    def _purge_media(self, include_uploads: bool):
        """Remove generated media directories."""
        media_root = os.path.abspath(str(settings.MEDIA_ROOT))
        if not os.path.isdir(media_root):
            self.stdout.write("  MEDIA_ROOT not found, skipping.")
            return

        targets = list(GENERATED_DIRS)
        if include_uploads:
            targets.extend(USER_UPLOADED_DIRS)

        removed = 0
        for dirname in sorted(targets):
            dirpath = os.path.join(media_root, dirname)
            if os.path.isdir(dirpath):
                shutil.rmtree(dirpath, ignore_errors=True)
                self.stdout.write(f"  Purged {dirname}/")
                removed += 1
            else:
                self.stdout.write(f"  Skip   {dirname}/  (not present)")

        self.stdout.write(f"  {removed} directories purged.")

    def _clean_migrations(self):
        """Remove all migration .py files except __init__.py."""
        apps_dir = os.path.join(settings.BASE_DIR, "apps")
        removed = 0

        for app_label in APP_LABELS:
            mig_dir = os.path.join(apps_dir, app_label, "migrations")
            if not os.path.isdir(mig_dir):
                continue
            for fname in os.listdir(mig_dir):
                if fname == "__init__.py" or fname == "__pycache__":
                    continue
                fpath = os.path.join(mig_dir, fname)
                if os.path.isfile(fpath) and fname.endswith(".py"):
                    os.remove(fpath)
                    removed += 1
                elif os.path.isdir(fpath) and fname == "__pycache__":
                    shutil.rmtree(fpath, ignore_errors=True)

            # Also clean __pycache__ inside migrations
            pycache = os.path.join(mig_dir, "__pycache__")
            if os.path.isdir(pycache):
                shutil.rmtree(pycache, ignore_errors=True)

        self.stdout.write(f"  Removed {removed} old migration files.")
