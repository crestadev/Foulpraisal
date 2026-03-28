from django.urls import path
from . import views

app_name = "roles_permissions"

urlpatterns = [
    path("", views.AvailableRolesView.as_view(), name="role-list"),
]
