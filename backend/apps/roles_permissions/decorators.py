"""
Decorators for view-level permission and plan feature checks.
"""
from functools import wraps
from rest_framework.response import Response
from rest_framework import status as http_status
from .utils import user_has_permission, user_has_plan_feature


def permission_required(*perm_codenames):
    """
    Decorator for DRF view methods.
    Checks that the authenticated user has ALL specified permissions.
    """
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(self_or_request, *args, **kwargs):
            # Support both APIView methods (self, request) and function views (request)
            if hasattr(self_or_request, 'request'):
                request = self_or_request.request
            else:
                request = self_or_request

            user = request.user
            if not user or not user.is_authenticated:
                return Response(
                    {"detail": "Authentication required."},
                    status=http_status.HTTP_401_UNAUTHORIZED,
                )
            for perm in perm_codenames:
                if not user_has_permission(user, perm):
                    return Response(
                        {"detail": f"Permission denied: {perm}"},
                        status=http_status.HTTP_403_FORBIDDEN,
                    )
            return view_func(self_or_request, *args, **kwargs)
        return wrapper
    if len(perm_codenames) == 1 and callable(perm_codenames[0]):
        # Used as @permission_required without arguments — error
        raise TypeError("permission_required() must be called with permission codenames.")
    return decorator


def plan_feature_required(*feature_codenames):
    """
    Decorator for DRF view methods.
    Checks that the user's org plan includes ALL specified features.
    """
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(self_or_request, *args, **kwargs):
            if hasattr(self_or_request, 'request'):
                request = self_or_request.request
            else:
                request = self_or_request

            user = request.user
            if not user or not user.is_authenticated:
                return Response(
                    {"detail": "Authentication required."},
                    status=http_status.HTTP_401_UNAUTHORIZED,
                )
            for feat in feature_codenames:
                if not user_has_plan_feature(user, feat):
                    return Response(
                        {"detail": f"Plan feature not available: {feat}. Upgrade your subscription."},
                        status=http_status.HTTP_403_FORBIDDEN,
                    )
            return view_func(self_or_request, *args, **kwargs)
        return wrapper
    if len(feature_codenames) == 1 and callable(feature_codenames[0]):
        raise TypeError("plan_feature_required() must be called with feature codenames.")
    return decorator
