from django.urls import path
from . import views

app_name = "roles_permissions"

urlpatterns = [
    # Roles
    path("", views.AvailableRolesView.as_view(), name="role-list"),

    # Team manager assignments
    path("team-assignments/", views.TeamManagerAssignmentListCreateView.as_view(), name="team-assignment-list"),
    path("team-assignments/<int:pk>/", views.TeamManagerAssignmentDeleteView.as_view(), name="team-assignment-delete"),
    path("team-assignments/by-team/<int:team_pk>/", views.TeamManagersByTeamView.as_view(), name="team-assignment-by-team"),
    path("my-teams/", views.MyManagedTeamsView.as_view(), name="my-teams"),

    # Analyst assignments
    path("analyst-assignments/", views.AnalystAssignmentListCreateView.as_view(), name="analyst-assignment-list"),
    path("analyst-assignments/<int:pk>/", views.AnalystAssignmentDeleteView.as_view(), name="analyst-assignment-delete"),

    # Referee assignments
    path("official-assignments/", views.RefereeAssignmentListCreateView.as_view(), name="official-assignment-list"),
    path("official-assignments/<int:pk>/", views.RefereeAssignmentDeleteView.as_view(), name="official-assignment-delete"),

    # My assigned matches (for analysts and officials)
    path("my-matches/", views.MyAssignedMatchesView.as_view(), name="my-matches"),

    # Workflow
    path("workflow/states/", views.WorkflowStatesView.as_view(), name="workflow-states"),
    path("workflow/<int:match_pk>/transition/", views.MatchWorkflowTransitionView.as_view(), name="workflow-transition"),
]
