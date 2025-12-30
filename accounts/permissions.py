from functools import wraps
from django.http import HttpResponseForbidden
from django.shortcuts import render

def in_group(user, group_name: str) -> bool:
    return user.is_authenticated and user.groups.filter(name=group_name).exists()

def role_required(group_name: str):
    def decorator(view_func):
        @wraps(view_func)
        def _wrapped(request, *args, **kwargs):
            if not in_group(request.user, group_name):
                return render(
                    request,
                    "errors/forbidden.html",
                    {"required_role": group_name},
                    status=403,
                )
            return view_func(request, *args, **kwargs)
        return _wrapped
    return decorator

def feature_required(feature_name: str):
    def decorator(view_func):
        @wraps(view_func)
        def _wrapped(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return HttpResponseForbidden("Forbidden")

            profile = getattr(request.user, "profile", None)
            if not profile or not profile.organisation:
                return HttpResponseForbidden("Forbidden")

            org = profile.organisation
            if not org.has_feature(feature_name):
                return render(
                    request,
                    "errors/feature_locked.html",
                    {"org": org, "feature": feature_name},
                    status=403,
                )

            return view_func(request, *args, **kwargs)
        return _wrapped
    return decorator
