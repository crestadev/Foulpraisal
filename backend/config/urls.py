"""
Root URL configuration.
"""
from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from django.db import connection
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from services.streaming import stream_media
from apps.matches.public_views import (
    PublicMatchListView,
    PublicMatchDetailView,
    PublicTeamListView,
    PublicTeamDetailView,
    PublicHomeView,
    PublicLiveView,
    PublicResultsView,
    PublicFixturesView,
    PublicSearchView,
    PublicOrgInfoView,
    PublicOrgDirectoryView,
    PublicOrgContactView,
    PublicPlatformContactView,
)


@api_view(["GET"])
@permission_classes([AllowAny])
def health_db(request):
    """Check MySQL connectivity and return status."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        db_settings = settings.DATABASES["default"]
        return Response({
            "status": "ok",
            "database": db_settings["NAME"],
            "engine": db_settings["ENGINE"],
            "host": db_settings["HOST"],
            "port": db_settings["PORT"],
        })
    except Exception as exc:
        return Response(
            {"status": "error", "detail": str(exc)},
            status=503,
        )


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/db/", health_db),
    path("api/health/db", health_db),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/matches/", include("apps.matches.urls")),
    path("api/analysis/", include("apps.analysis.urls")),
    path("api/organizations/", include("apps.organizations.urls")),
    path("api/contact/", include("apps.contact.urls")),
    path("api/roles/", include("apps.roles_permissions.urls")),
    path("api/subscriptions/", include("apps.subscriptions.urls")),
    path("api/invitations/", include("apps.invitations.urls")),
    path("api/owner/", include("apps.owner_portal.urls")),
    path("api/live/", include("apps.live_mode.urls")),

    # ── Public Web API (unauthenticated, read-only) ──────────────
    # Platform-level
    path("api/public/orgs/", PublicOrgDirectoryView.as_view(), name="public-org-directory"),
    path("api/public/contact/", PublicPlatformContactView.as_view(), name="public-platform-contact"),

    # Org-scoped public pages
    path("api/public/<slug:org_slug>/info/", PublicOrgInfoView.as_view(), name="public-org-info"),
    path("api/public/<slug:org_slug>/contact/", PublicOrgContactView.as_view(), name="public-org-contact"),
    path("api/public/<slug:org_slug>/home/", PublicHomeView.as_view(), name="public-home"),
    path("api/public/<slug:org_slug>/live/", PublicLiveView.as_view(), name="public-live"),
    path("api/public/<slug:org_slug>/results/", PublicResultsView.as_view(), name="public-results"),
    path("api/public/<slug:org_slug>/fixtures/", PublicFixturesView.as_view(), name="public-fixtures"),
    path("api/public/<slug:org_slug>/search/", PublicSearchView.as_view(), name="public-search"),
    path("api/public/<slug:org_slug>/matches/", PublicMatchListView.as_view(), name="public-matches"),
    path("api/public/<slug:org_slug>/matches/<int:pk>/", PublicMatchDetailView.as_view(), name="public-match-detail"),
    path("api/public/<slug:org_slug>/teams/", PublicTeamListView.as_view(), name="public-teams"),
    path("api/public/<slug:org_slug>/teams/<int:pk>/", PublicTeamDetailView.as_view(), name="public-team-detail"),
]

if settings.DEBUG:
    # Byte-range streaming for video files (seeking support)
    urlpatterns += [
        re_path(r"^media/(?P<filepath>.+)$", stream_media),
    ]
    # Static files (non-media)
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
