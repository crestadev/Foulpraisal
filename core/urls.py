from django.urls import path
from .views import (
    dashboard,
    upload_match_video,
    start_live_analysis,
    manual_trigger_incident,
    override_ai_decision,
    view_player_analytics,
    export_reports,
)

urlpatterns = [
    path("", dashboard, name="dashboard"),
    path("upload/", upload_match_video, name="upload"),
    path("live/start/", start_live_analysis, name="live_start"),
    path("incidents/manual-trigger/", manual_trigger_incident, name="manual_trigger"),
    path("incidents/override/", override_ai_decision, name="override"),
    path("analytics/players/", view_player_analytics, name="player_analytics"),
    path("reports/export/", export_reports, name="export_reports"),
]
