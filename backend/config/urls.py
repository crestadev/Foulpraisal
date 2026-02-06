from django.contrib import admin
from django.urls import path
from django.conf import settings
from django.conf.urls.static import static
from rest_framework_simplejwt.views import TokenRefreshView

# Import modular views
from core.api.views import (
    # Auth
    RegisterOrganisationView,
    CurrentUserView,
    # Dashboard
    DashboardView,
    # Teams
    TeamListCreateView,
    # Players
    PlayerListCreateView,
    # Matches
    MatchListCreateView,
    # Media
    MatchMediaListView,
    MatchMediaUploadView,
    MatchMediaImportURLView,
    # Processing
    StartProcessingView,
    ProcessingStatusView,
    SimulateJobView,
    # Live
    LiveStartView,
    LiveStopView,
    LiveEventListCreateView,
    # Stream
    StreamConfigView,
    StreamConnectView,
    StreamStatusView,
    # Incidents
    OrgIncidentsView,
    MatchIncidentsView,
    ManualIncidentCreateView,
    IncidentOverrideView,
    IncidentClipUpdateView,
    # Results
    MatchResultsView,
    # Player Stats
    MatchPlayerStatsView,
    # Invites
    InviteUserView,
    AcceptInviteView,
)
from core.jwt_views import EmailOrUsernameTokenObtainPairView


urlpatterns = [
    path("admin/", admin.site.urls),

    # Auth
    path("api/auth/login/", EmailOrUsernameTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("api/auth/register/", RegisterOrganisationView.as_view()),
    path("api/auth/me/", CurrentUserView.as_view()),
    
    # Dashboard
    path("api/dashboard/", DashboardView.as_view()),
    
    # Teams & Players
    path("api/teams/", TeamListCreateView.as_view()),
    path("api/teams/<int:team_id>/players/", PlayerListCreateView.as_view()),
    
    # Matches
    path("api/matches/", MatchListCreateView.as_view()),
    
    # Organisation / Invites
    path("api/org/invite/", InviteUserView.as_view()),
    path("api/org/invite/accept/", AcceptInviteView.as_view()),
    
    # Media
    path("api/matches/<int:match_id>/media/", MatchMediaListView.as_view()),
    path("api/matches/<int:match_id>/media/upload/", MatchMediaUploadView.as_view()),
    path("api/matches/<int:match_id>/media/import-url/", MatchMediaImportURLView.as_view()),
    
    # Processing
    path("api/matches/<int:match_id>/process/start/", StartProcessingView.as_view()),
    path("api/matches/<int:match_id>/process/status/", ProcessingStatusView.as_view()),
    path("api/jobs/<int:job_id>/simulate/", SimulateJobView.as_view()),
    
    # Live
    path("api/matches/<int:match_id>/live/start/", LiveStartView.as_view()),
    path("api/matches/<int:match_id>/live/stop/", LiveStopView.as_view()),
    path("api/matches/<int:match_id>/live/events/", LiveEventListCreateView.as_view()),
    
    # Stream
    path("api/matches/<int:match_id>/stream/config/", StreamConfigView.as_view()),
    path("api/matches/<int:match_id>/stream/connect/", StreamConnectView.as_view()),
    path("api/matches/<int:match_id>/stream/status/", StreamStatusView.as_view()),

    # Incidents - org-wide and match-specific
    path("api/incidents/", OrgIncidentsView.as_view()),
    path("api/incidents/<int:incident_id>/override/", IncidentOverrideView.as_view()),
    path("api/incidents/<int:incident_id>/clip/", IncidentClipUpdateView.as_view()),
    path("api/matches/<int:match_id>/incidents/", MatchIncidentsView.as_view()),
    path("api/matches/<int:match_id>/incidents/manual/", ManualIncidentCreateView.as_view()),
    
    # Results
    path("api/matches/<int:match_id>/results/", MatchResultsView.as_view()),
    
    # Player Stats
    path("api/matches/<int:match_id>/player-stats/", MatchPlayerStatsView.as_view()),
]

urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
