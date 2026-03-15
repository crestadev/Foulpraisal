from django.urls import path
from . import views

app_name = "analysis"

urlpatterns = [
    path("<int:match_id>/start/", views.StartAnalysisView.as_view(), name="start"),
    path("<int:pk>/status/", views.AnalysisStatusView.as_view(), name="status"),
    path("<int:pk>/result/", views.AnalysisResultView.as_view(), name="result"),
    path("<int:job_id>/cancel/", views.CancelAnalysisView.as_view(), name="cancel"),
    path("match/<int:match_id>/", views.MatchAnalysisListView.as_view(), name="match-jobs"),
    # Pitch calibration
    path("calibration/<int:match_id>/", views.CalibrationView.as_view(), name="calibration"),
    path("frame/<int:match_id>/", views.ExtractFrameView.as_view(), name="extract-frame"),
]
