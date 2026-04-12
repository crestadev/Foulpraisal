from django.urls import path
from . import views

app_name = "matches"

urlpatterns = [
    # ── Dashboard ────────────────────────────────────────────────
    path("dashboard/summary/", views.DashboardSummaryView.as_view(), name="dashboard-summary"),

    # ── Matches ──────────────────────────────────────────────────
    path("", views.MatchListView.as_view(), name="list"),
    path("create/", views.MatchCreateView.as_view(), name="create"),
    path("manual-create/", views.MatchManualCreateView.as_view(), name="manual-create"),
    path("available/", views.MatchListDraftView.as_view(), name="available"),
    path("<int:pk>/", views.MatchDetailView.as_view(), name="detail"),
    path("<int:pk>/update/", views.MatchUpdateView.as_view(), name="update"),
    path("<int:pk>/delete/", views.MatchDeleteView.as_view(), name="delete"),
    path("<int:pk>/attach-upload/", views.MatchAttachUploadView.as_view(), name="attach-upload"),
    path("<int:pk>/import-live/", views.MatchImportLiveView.as_view(), name="import-live"),
    path("<int:pk>/publish/", views.MatchPublishView.as_view(), name="publish"),
    path("<int:pk>/archive/", views.MatchArchiveView.as_view(), name="archive"),
    path("<int:pk>/restore/", views.MatchRestoreView.as_view(), name="restore"),
    path("<int:pk>/events/", views.MatchEventListCreateView.as_view(), name="events"),
    path("<int:match_pk>/events/<int:pk>/", views.MatchEventDetailView.as_view(), name="event-detail"),
    path("<int:pk>/labels/", views.PlayerLabelListCreateView.as_view(), name="labels"),
    path("<int:pk>/assignments/", views.MatchAssignmentView.as_view(), name="assignments"),

    # ── Publication Requests ─────────────────────────────────────
    path("publication-requests/", views.PublicationRequestListCreateView.as_view(), name="pub-requests"),
    path("publication-requests/count/", views.PublicationRequestCountView.as_view(), name="pub-request-count"),
    path("publication-requests/<int:pk>/review/", views.PublicationRequestReviewView.as_view(), name="pub-request-review"),

    # ── Global Teams ─────────────────────────────────────────────
    path("teams/", views.TeamListCreateView.as_view(), name="team-list"),
    path("teams/analytics/bulk/", views.TeamBulkAnalyticsView.as_view(), name="team-bulk-analytics"),
    path("teams/<int:pk>/", views.TeamDetailView.as_view(), name="team-detail"),
    path("teams/<int:pk>/analytics/", views.TeamAnalyticsView.as_view(), name="team-analytics"),
    path("teams/<int:pk>/logo/", views.TeamLogoView.as_view(), name="team-logo"),
    path("teams/<int:team_pk>/players/", views.RosterPlayerListCreateView.as_view(), name="roster-list"),
    path("teams/<int:team_pk>/players/<int:pk>/", views.RosterPlayerDetailView.as_view(), name="roster-detail"),
]
