# core/api/views/__init__.py
# Views package - imports all view classes for easy access

from .auth import RegisterOrganisationView, CurrentUserView
from .dashboard import DashboardView
from .teams import TeamListCreateView
from .players import PlayerListCreateView
from .matches import MatchListCreateView
from .media import MatchMediaListView, MatchMediaUploadView, MatchMediaImportURLView
from .processing import StartProcessingView, ProcessingStatusView, SimulateJobView
from .live import LiveStartView, LiveStopView, LiveEventListCreateView
from .stream import StreamConfigView, StreamConnectView, StreamStatusView
from .incidents import (
    OrgIncidentsView,
    MatchIncidentsView,
    ManualIncidentCreateView,
    IncidentOverrideView,
    IncidentClipUpdateView,
)
from .results import MatchResultsView
from .player_stats import MatchPlayerStatsView
from .invites import InviteUserView, AcceptInviteView

__all__ = [
    # Auth
    "RegisterOrganisationView",
    "CurrentUserView",
    # Dashboard
    "DashboardView",
    # Teams
    "TeamListCreateView",
    # Players
    "PlayerListCreateView",
    # Matches
    "MatchListCreateView",
    # Media
    "MatchMediaListView",
    "MatchMediaUploadView",
    "MatchMediaImportURLView",
    # Processing
    "StartProcessingView",
    "ProcessingStatusView",
    "SimulateJobView",
    # Live
    "LiveStartView",
    "LiveStopView",
    "LiveEventListCreateView",
    # Stream
    "StreamConfigView",
    "StreamConnectView",
    "StreamStatusView",
    # Incidents
    "OrgIncidentsView",
    "MatchIncidentsView",
    "ManualIncidentCreateView",
    "IncidentOverrideView",
    "IncidentClipUpdateView",
    # Results
    "MatchResultsView",
    # Player Stats
    "MatchPlayerStatsView",
    # Invites
    "InviteUserView",
    "AcceptInviteView",
]
