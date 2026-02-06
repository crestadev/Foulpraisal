# core/api/permissions/subscription.py
"""
Subscription-level permissions and feature gating.
"""
from rest_framework.permissions import BasePermission
from functools import wraps
from rest_framework.response import Response
from rest_framework import status


# Feature limits by subscription tier
SUBSCRIPTION_FEATURES = {
    "FREE": {
        "max_teams": 2,
        "max_players_per_team": 25,
        "max_matches_per_month": 5,
        "max_media_per_match": 2,
        "max_media_size_mb": 100,
        "live_streaming": False,
        "ai_analysis": False,
        "advanced_stats": False,
        "export_reports": False,
        "api_access": False,
    },
    "PREMIUM": {
        "max_teams": 50,
        "max_players_per_team": 100,
        "max_matches_per_month": -1,  # Unlimited
        "max_media_per_match": 10,
        "max_media_size_mb": 500,
        "live_streaming": True,
        "ai_analysis": True,
        "advanced_stats": True,
        "export_reports": True,
        "api_access": True,
    },
}


class IsPremiumOrg(BasePermission):
    """
    Allows access only to premium organisations.
    """
    message = "This feature requires a premium subscription."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        return membership.organisation.subscription_tier == "PREMIUM"


class HasFeature(BasePermission):
    """
    Base permission class for feature-gated access.
    Override `feature_name` in subclasses.
    """
    feature_name = None
    message = "This feature is not available on your current subscription."

    def has_permission(self, request, view):
        if not self.feature_name:
            return True
        if not request.user or not request.user.is_authenticated:
            return False
        membership = getattr(request.user, "org_membership", None)
        if not membership:
            return False
        
        tier = membership.organisation.subscription_tier
        features = SUBSCRIPTION_FEATURES.get(tier, SUBSCRIPTION_FEATURES["FREE"])
        return features.get(self.feature_name, False)


class HasLiveStreaming(HasFeature):
    """Permission requiring live streaming feature."""
    feature_name = "live_streaming"
    message = "Live streaming requires a premium subscription."


class HasAIAnalysis(HasFeature):
    """Permission requiring AI analysis feature."""
    feature_name = "ai_analysis"
    message = "AI analysis requires a premium subscription."


class HasAdvancedStats(HasFeature):
    """Permission requiring advanced stats feature."""
    feature_name = "advanced_stats"
    message = "Advanced statistics require a premium subscription."


def check_subscription_feature(user, feature_name):
    """
    Check if user's organisation has access to a feature.
    
    Args:
        user: User instance
        feature_name: Feature key from SUBSCRIPTION_FEATURES
        
    Returns:
        bool: True if feature is available
    """
    if not user or not user.is_authenticated:
        return False
    membership = getattr(user, "org_membership", None)
    if not membership:
        return False
    
    tier = membership.organisation.subscription_tier
    features = SUBSCRIPTION_FEATURES.get(tier, SUBSCRIPTION_FEATURES["FREE"])
    return features.get(feature_name, False)


def get_subscription_limit(user, limit_name):
    """
    Get a specific limit value for user's subscription.
    
    Args:
        user: User instance
        limit_name: Limit key from SUBSCRIPTION_FEATURES
        
    Returns:
        Limit value or None if not found
    """
    if not user or not user.is_authenticated:
        return SUBSCRIPTION_FEATURES["FREE"].get(limit_name)
    
    membership = getattr(user, "org_membership", None)
    if not membership:
        return SUBSCRIPTION_FEATURES["FREE"].get(limit_name)
    
    tier = membership.organisation.subscription_tier
    features = SUBSCRIPTION_FEATURES.get(tier, SUBSCRIPTION_FEATURES["FREE"])
    return features.get(limit_name)


def require_feature(feature_name):
    """
    Decorator to require a subscription feature for a view function.
    
    Usage:
        @require_feature('ai_analysis')
        def my_view(request):
            ...
    """
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            if not check_subscription_feature(request.user, feature_name):
                return Response(
                    {"error": f"This feature ({feature_name}) requires a premium subscription."},
                    status=status.HTTP_403_FORBIDDEN
                )
            return view_func(request, *args, **kwargs)
        return wrapper
    return decorator
