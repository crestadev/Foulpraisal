from django.urls import path
from . import views

app_name = "roles_permissions"

urlpatterns = [
    path("", views.AvailableRolesView.as_view(), name="role-list"),
    path("team-assignments/", views.TeamManagerAssignmentListCreateView.as_view(), name="team-assignment-list"),
    path("team-assignments/<int:pk>/", views.TeamManagerAssignmentDeleteView.as_view(), name="team-assignment-delete"),
    path("team-assignments/by-team/<int:team_pk>/", views.TeamManagersByTeamView.as_view(), name="team-assignment-by-team"),
    path("my-teams/", views.MyManagedTeamsView.as_view(), name="my-teams"),
]
