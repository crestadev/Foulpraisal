"""
Live Mode URL configuration.
"""
from django.urls import path
from . import views

app_name = "live_mode"

urlpatterns = [
    # Config
    path("config/", views.LiveConfigView.as_view(), name="config"),

    # Sessions
    path("sessions/", views.SessionListCreateView.as_view(), name="session-list-create"),
    path("sessions/<int:session_id>/", views.SessionDetailView.as_view(), name="session-detail"),
    path("sessions/<int:session_id>/team-setup/", views.SessionTeamSetupView.as_view(), name="session-team-setup"),
    path("sessions/<int:session_id>/start/", views.SessionStartView.as_view(), name="session-start"),
    path("sessions/<int:session_id>/stop/", views.SessionStopView.as_view(), name="session-stop"),
    path("sessions/<int:session_id>/save-to-match/", views.SaveToMatchView.as_view(), name="session-save-to-match"),
    path("sessions/<int:session_id>/delete/", views.SessionDeleteView.as_view(), name="session-delete"),
    path("sessions/<int:session_id>/heartbeat/", views.SessionHeartbeatView.as_view(), name="session-heartbeat"),
    path("sessions/<int:session_id>/preview-frame/", views.SessionPreviewFrameView.as_view(), name="session-preview-frame"),
    path("sessions/<int:session_id>/preview-segment/", views.SessionPreviewSegmentView.as_view(), name="session-preview-segment"),
    path("sessions/<int:session_id>/incidents/", views.SessionIncidentsView.as_view(), name="session-incidents"),
    path("sessions/<int:session_id>/manual-trigger/", views.ManualTriggerView.as_view(), name="manual-trigger"),

    # Incidents
    path("incidents/<int:incident_id>/", views.IncidentDetailView.as_view(), name="incident-detail"),
    path("incidents/<int:incident_id>/upload-snapshot/", views.IncidentUploadSnapshotView.as_view(), name="incident-upload"),
    path("incidents/<int:incident_id>/review/", views.IncidentReviewView.as_view(), name="incident-review"),
    path("incidents/<int:incident_id>/delete/", views.IncidentDeleteView.as_view(), name="incident-delete"),

    # Trim Review
    path("sessions/<int:session_id>/trim-review/context/", views.TrimReviewContextView.as_view(), name="trim-review-context"),
    path("sessions/<int:session_id>/trim-review/analyze/", views.TrimReviewAnalyzeView.as_view(), name="trim-review-analyze"),
    path("sessions/<int:session_id>/trim-review/save/", views.TrimReviewSaveView.as_view(), name="trim-review-save"),
    path("sessions/<int:session_id>/trim-review/cleanup/", views.TrimReviewCleanupView.as_view(), name="trim-review-cleanup"),

    # Source status
    path("sessions/<int:session_id>/source-status/", views.SourceStatusView.as_view(), name="source-status"),

    # RTSP
    path("rtsp/test/", views.RTSPTestConnectionView.as_view(), name="rtsp-test"),

    # Match Events (timeline)
    path("sessions/<int:session_id>/events/", views.SessionEventsView.as_view(), name="session-events"),
    path("events/<int:event_id>/", views.EventDetailView.as_view(), name="event-detail"),

    # Toggle public / Watch (spectator)
    path("sessions/<int:session_id>/toggle-public/", views.SessionTogglePublicView.as_view(), name="session-toggle-public"),
    path("sessions/<int:session_id>/confirm-publish/", views.SessionConfirmPublishView.as_view(), name="session-confirm-publish"),
    path("watch/", views.WatchableSessionsView.as_view(), name="watchable-sessions"),
    path("watch/<int:session_id>/", views.WatchSessionDetailView.as_view(), name="watch-session-detail"),
    path("watch/<int:session_id>/events/", views.WatchSessionEventsView.as_view(), name="watch-session-events"),
    path("watch/<int:session_id>/incidents/", views.WatchSessionIncidentsView.as_view(), name="watch-session-incidents"),
    path("watch/<int:session_id>/preview-segment/", views.WatchPreviewSegmentView.as_view(), name="watch-preview-segment"),
]
