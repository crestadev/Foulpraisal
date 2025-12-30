from django.contrib.auth.decorators import login_required
from django.http import HttpResponse
from django.shortcuts import render

from accounts.permissions import role_required, feature_required
from accounts.roles import ROLE_ANALYST, ROLE_REFEREE, ROLE_COACH
from accounts.features import (
    FEATURE_LIVE_ANALYSIS,
    FEATURE_MANUAL_TRIGGER,
    FEATURE_EXPORT_REPORTS,
)

@login_required
def dashboard(request):
    org = request.user.profile.organisation
    context = {
        "org": org,
        "can_live": org.has_feature(FEATURE_LIVE_ANALYSIS),
        "can_manual_trigger": org.has_feature(FEATURE_MANUAL_TRIGGER),
        "can_export": org.has_feature(FEATURE_EXPORT_REPORTS),
    }
    return render(request, "core/dashboard.html", context)

@login_required
@role_required(ROLE_ANALYST)
def upload_match_video(request):
    return HttpResponse("Upload Mode: OK (Analyst-only)")

@login_required
@role_required(ROLE_ANALYST)
@feature_required(FEATURE_LIVE_ANALYSIS)
def start_live_analysis(request):
    return HttpResponse("Live Mode: OK (Premium feature + Analyst)")

@login_required
@role_required(ROLE_REFEREE)
@feature_required(FEATURE_MANUAL_TRIGGER)
def manual_trigger_incident(request):
    return HttpResponse("Manual Trigger: OK (Premium feature + Referee)")

@login_required
@role_required(ROLE_REFEREE)
def override_ai_decision(request):
    return HttpResponse("Override Decision: OK (Referee-only)")

@login_required
@role_required(ROLE_COACH)
def view_player_analytics(request):
    return HttpResponse("Player Analytics: OK (Coach-only view)")

@login_required
@role_required(ROLE_ANALYST)
@feature_required(FEATURE_EXPORT_REPORTS)
def export_reports(request):
    return HttpResponse("Export Reports: OK (Premium feature + Analyst)")
