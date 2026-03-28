"""Integration test: verify MySQL connectivity and all Django models."""
import os
import django

os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings.dev"
django.setup()

from django.db import connection
from django.conf import settings
from django.db.models import Count, Q


def main():
    db_cfg = settings.DATABASES["default"]

    # 1. Verify MySQL connection
    print("=== 1. MySQL Connection ===")
    with connection.cursor() as c:
        c.execute("SELECT VERSION()")
        ver = c.fetchone()[0]
        print(f"  MySQL version: {ver}")
        print(f"  Database: {db_cfg['NAME']}")
        print(f"  Engine: {db_cfg['ENGINE']}")
        print(f"  Host: {db_cfg['HOST']}:{db_cfg['PORT']}")
        print("  OK")

    # 2. Verify all tables
    print("\n=== 2. Tables Created ===")
    with connection.cursor() as c:
        c.execute("SHOW TABLES")
        tables = [r[0] for r in c.fetchall()]
        print(f"  Count: {len(tables)}")
        for t in tables:
            print(f"    - {t}")
        print("  OK")

    # 3. Verify key models can query
    print("\n=== 3. Model Queries ===")
    from apps.matches.models import Match, Team
    from apps.accounts.models import User
    from apps.analysis.models import AnalysisJob, FoulCandidate, FoulReviewJob

    models_to_test = [
        ("Users", User),
        ("Matches", Match),
        ("Teams", Team),
        ("AnalysisJobs", AnalysisJob),
        ("FoulCandidates", FoulCandidate),
        ("FoulReviewJobs", FoulReviewJob),
    ]
    for name, model in models_to_test:
        count = model.objects.count()
        print(f"  {name}: {count} rows")
    print("  OK")

    # 4. Dashboard summary query
    print("\n=== 4. Dashboard Summary Query ===")
    counts = Match.objects.aggregate(
        total=Count("id"),
        uploaded=Count("id", filter=Q(status="uploaded")),
        processing=Count("id", filter=Q(status="processing")),
        completed=Count("id", filter=Q(status="completed")),
        failed=Count("id", filter=Q(status="failed")),
    )
    counts["teams"] = Team.objects.count()
    print(f"  {counts}")
    print("  OK")

    print("\n=== ALL TESTS PASSED ===")


if __name__ == "__main__":
    main()
