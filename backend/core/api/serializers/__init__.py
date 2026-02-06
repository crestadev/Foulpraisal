# core/api/serializers/__init__.py
# Serializers package - imports all serializers for easy access

from .auth import RegisterOrganisationSerializer, CurrentUserSerializer
from .teams import TeamSerializer
from .players import PlayerSerializer
from .matches import MatchSerializer
from .media import MatchMediaListSerializer, ImportMediaURLSerializer
from .processing import ProcessingJobSerializer, SimulateJobSerializer
from .live import LiveSessionSerializer, LiveEventSerializer, CreateLiveEventSerializer
from .stream import StreamConfigSerializer, StreamConfigCreateSerializer
from .incidents import (
    IncidentSerializer,
    IncidentVideoRefSerializer,
    ManualIncidentCreateSerializer,
    IncidentOverrideSerializer,
    IncidentClipUpdateSerializer,
)
from .results import MatchResultSerializer, MatchResultCreateSerializer
from .player_stats import PlayerStatSerializer, PlayerStatCreateSerializer
from .invites import (
    OrganisationInviteSerializer,
    InviteUserSerializer,
    AcceptInviteSerializer,
    ResendInviteSerializer,
)

__all__ = [
    # Auth
    "RegisterOrganisationSerializer",
    "CurrentUserSerializer",
    # Teams
    "TeamSerializer",
    # Players
    "PlayerSerializer",
    # Matches
    "MatchSerializer",
    # Media
    "MatchMediaListSerializer",
    "ImportMediaURLSerializer",
    # Processing
    "ProcessingJobSerializer",
    "SimulateJobSerializer",
    # Live
    "LiveSessionSerializer",
    "LiveEventSerializer",
    "CreateLiveEventSerializer",
    # Stream
    "StreamConfigSerializer",
    "StreamConfigCreateSerializer",
    # Incidents
    "IncidentSerializer",
    "IncidentVideoRefSerializer",
    "ManualIncidentCreateSerializer",
    "IncidentOverrideSerializer",
    "IncidentClipUpdateSerializer",
    # Results
    "MatchResultSerializer",
    "MatchResultCreateSerializer",
    # Player Stats
    "PlayerStatSerializer",
    "PlayerStatCreateSerializer",
    # Invites
    "OrganisationInviteSerializer",
    "InviteUserSerializer",
    "AcceptInviteSerializer",
    "ResendInviteSerializer",
]
