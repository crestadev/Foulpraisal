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
    path("sessions/<int:session_id>/start/", views.SessionStartView.as_view(), name="session-start"),
    path("sessions/<int:session_id>/stop/", views.SessionStopView.as_view(), name="session-stop"),
    path("sessions/<int:session_id>/delete/", views.SessionDeleteView.as_view(), name="session-delete"),
    path("sessions/<int:session_id>/incidents/", views.SessionIncidentsView.as_view(), name="session-incidents"),
    path("sessions/<int:session_id>/manual-trigger/", views.ManualTriggerView.as_view(), name="manual-trigger"),

    # Incidents
    path("incidents/<int:incident_id>/", views.IncidentDetailView.as_view(), name="incident-detail"),
    path("incidents/<int:incident_id>/upload-snapshot/", views.IncidentUploadSnapshotView.as_view(), name="incident-upload"),
    path("incidents/<int:incident_id>/review/", views.IncidentReviewView.as_view(), name="incident-review"),
    path("incidents/<int:incident_id>/delete/", views.IncidentDeleteView.as_view(), name="incident-delete"),
]
