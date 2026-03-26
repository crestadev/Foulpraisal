"""
Live Mode URL configuration.
"""
from django.urls import path
from . import views

urlpatterns = [
    # Sessions
    path("sessions/", views.create_live_session, name="live-session-create"),
    path("sessions/list/", views.list_live_sessions, name="live-session-list"),
    path("sessions/<int:session_id>/", views.get_live_session, name="live-session-detail"),
    path("sessions/<int:session_id>/start/", views.start_live_session, name="live-session-start"),
    path("sessions/<int:session_id>/stop/", views.stop_live_session, name="live-session-stop"),
    path("sessions/<int:session_id>/delete/", views.delete_live_session, name="live-session-delete"),

    # Source status
    path("sessions/<int:session_id>/source-status/", views.source_status_view, name="live-source-status"),

    # RTSP validation
    path("rtsp/validate/", views.validate_rtsp_view, name="live-rtsp-validate"),

    # Session incidents
    path("sessions/<int:session_id>/incidents/", views.list_session_incidents, name="live-session-incidents"),
    path("sessions/<int:session_id>/manual-trigger/", views.manual_trigger, name="live-manual-trigger"),

    # Incident actions
    path("incidents/<int:incident_id>/", views.get_incident, name="live-incident-detail"),
    path("incidents/<int:incident_id>/upload-segments/", views.upload_segments, name="live-incident-upload"),
    path("incidents/<int:incident_id>/review/", views.review_incident_view, name="live-incident-review"),
    path("incidents/<int:incident_id>/delete/", views.delete_incident_view, name="live-incident-delete"),

    # Trim Review
    path("sessions/<int:session_id>/trim-review/context/", views.trim_review_context, name="trim-review-context"),
    path("sessions/<int:session_id>/trim-review/analyze/", views.trim_review_analyze, name="trim-review-analyze"),
    path("sessions/<int:session_id>/trim-review/save/", views.trim_review_save, name="trim-review-save"),
]
