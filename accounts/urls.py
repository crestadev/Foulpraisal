from django.urls import path
from django.contrib.auth import views as auth_views
from .views import accept_invite, organisation_signup, request_premium

urlpatterns = [
    path("signup/", organisation_signup, name="org_signup"),
    path("login/", auth_views.LoginView.as_view(template_name="accounts/login.html"), name="login"),
    path("logout/", auth_views.LogoutView.as_view(), name="logout"),
    path("invite/<uidb64>/<token>/", accept_invite, name="accept_invite"),
    path("request-premium/", request_premium, name="request_premium"),

]
