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
    # Foul review
    path("foul-review/<int:match_id>/start/", views.StartFoulReviewView.as_view(), name="foul-review-start"),
    path("foul-review/<int:pk>/status/", views.FoulReviewStatusView.as_view(), name="foul-review-status"),
    path("foul-review/<int:pk>/result/", views.FoulReviewResultView.as_view(), name="foul-review-result"),
    path("foul-review/<int:pk>/cancel/", views.CancelFoulReviewView.as_view(), name="foul-review-cancel"),
    path("foul-review/match/<int:match_id>/", views.MatchFoulReviewListView.as_view(), name="foul-review-match"),
    # Foul candidates (persisted review data)
    path("foul-candidates/<int:match_id>/", views.FoulCandidateListView.as_view(), name="foul-candidates-list"),
    path("foul-candidates/<int:pk>/review/", views.FoulCandidateReviewView.as_view(), name="foul-candidate-review"),
    # Imported live foul incidents
    path("match-foul-incidents/<int:match_id>/", views.MatchFoulIncidentListView.as_view(), name="match-foul-incidents"),
]
