from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.contrib.auth.forms import SetPasswordForm
from django.http import HttpResponseBadRequest
from django.shortcuts import render, redirect
from django.urls import reverse
from django.utils.http import urlsafe_base64_decode

from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.models import Group

from .forms import OrganisationSignupForm
from .models import Organisation
from .roles import ROLE_ADMIN

from django.contrib.auth.decorators import login_required

from .models import PremiumUpgradeRequest
from .permissions import role_required

def organisation_signup(request):
    if request.user.is_authenticated:
        return redirect("dashboard")

    if request.method == "POST":
        form = OrganisationSignupForm(request.POST)
        if form.is_valid():
            org_name = form.cleaned_data["organisation_name"]
            org = Organisation.objects.create(name=org_name, plan=Organisation.PLAN_FREE)

            user = form.save(commit=True)
            user.email = form.cleaned_data["email"]
            user.is_active = True
            user.save(update_fields=["email", "is_active"])

            # Ensure profile exists (signal should handle it) then attach org
            user.profile.organisation = org
            user.profile.save(update_fields=["organisation"])

            # Assign org admin role
            admin_group = Group.objects.get(name=ROLE_ADMIN)
            user.groups.add(admin_group)

            login(request, user)
            messages.success(request, "Organisation created. You are now the organisation administrator.")
            return redirect("dashboard")
    else:
        form = OrganisationSignupForm()

    return render(request, "accounts/org_signup.html", {"form": form})


def accept_invite(request, uidb64: str, token: str):
    try:
        uid = urlsafe_base64_decode(uidb64).decode()
        user = User.objects.get(pk=uid)
    except Exception:
        return HttpResponseBadRequest("Invalid invite link")

    if not default_token_generator.check_token(user, token):
        return HttpResponseBadRequest("Invite link expired or invalid")

    if request.method == "POST":
        form = SetPasswordForm(user, request.POST)
        if form.is_valid():
            form.save()
            user.is_active = True
            user.save(update_fields=["is_active"])
            return redirect("login")
    else:
        form = SetPasswordForm(user)

    return render(request, "accounts/accept_invite.html", {"form": form, "user": user})



@login_required
@role_required(ROLE_ADMIN)
def request_premium(request):
    org = request.user.profile.organisation

    # If already premium, nothing to request
    if org.plan == "PREMIUM":
        return HttpResponseBadRequest("Organisation is already Premium.")

    # Prevent spam: only one pending request at a time
    if PremiumUpgradeRequest.objects.filter(organisation=org, status=PremiumUpgradeRequest.STATUS_PENDING).exists():
        return HttpResponseBadRequest("A premium upgrade request is already pending.")

    PremiumUpgradeRequest.objects.create(
        organisation=org,
        requested_by=request.user,
        status=PremiumUpgradeRequest.STATUS_PENDING,
    )
    return redirect("dashboard")