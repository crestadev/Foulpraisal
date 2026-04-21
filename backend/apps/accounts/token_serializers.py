from django.contrib.auth import authenticate, get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

User = get_user_model()


class EmailOrUsernameTokenSerializer(serializers.Serializer):
    """
    Accept 'username' field which can be either a username or email.
    Returns access + refresh JWT tokens.
    Blocks deactivated users with a clear message.
    """

    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        identifier = attrs["username"]
        password = attrs["password"]

        # First, check if a user with this identifier exists and is deactivated
        try:
            from django.db.models import Q
            user_check = User.objects.get(Q(username=identifier) | Q(email=identifier))
            if not user_check.email_verified:
                raise serializers.ValidationError(
                    {"detail": "Please verify your email address before logging in.", "email_unverified": True, "email": user_check.email},
                    code="email_unverified",
                )
            if not user_check.is_active_member:
                raise serializers.ValidationError(
                    {"detail": "Your account has been suspended by an administrator. Contact your organization administrator for assistance.", "member_suspended": True},
                    code="member_suspended",
                )
            if not user_check.is_active:
                raise serializers.ValidationError(
                    {"detail": "Your account has been suspended by an administrator. Contact your organization administrator for assistance.", "member_suspended": True},
                    code="member_suspended",
                )
            org = getattr(user_check, "organization", None)
            if org and not org.is_active:
                raise serializers.ValidationError(
                    {"detail": "Your organization has been suspended. Please contact support for assistance.", "org_suspended": True},
                    code="org_suspended",
                )
        except User.DoesNotExist:
            pass  # Will fail at authenticate below
        except User.MultipleObjectsReturned:
            pass  # Let authenticate handle it

        user = authenticate(
            request=self.context.get("request"),
            username=identifier,
            password=password,
        )

        if user is None:
            raise serializers.ValidationError(
                {"detail": "Invalid credentials."},
                code="invalid_credentials",
            )

        refresh = RefreshToken.for_user(user)
        return {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        }
