from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from apps.accounts.models import normalize_email
from apps.roles_permissions.utils import get_user_permissions, get_user_plan_features

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    """
    Public registration — creates a new org + user as org_admin.
    """
    password = serializers.CharField(write_only=True, validators=[validate_password])
    password_confirm = serializers.CharField(write_only=True)
    organization_name = serializers.CharField(max_length=200, write_only=True)

    class Meta:
        model = User
        fields = ("id", "username", "email", "password", "password_confirm", "organization_name")
        read_only_fields = ("id",)

    def validate_organization_name(self, value):
        from apps.organizations.models import Organization
        if Organization.objects.filter(name__iexact=value).exists():
            raise serializers.ValidationError(
                "An organization with this name already exists. Please choose a different organization name."
            )
        return value

    def validate_email(self, value):
        normalized = normalize_email(value)
        if User.objects.filter(email=normalized).exists():
            raise serializers.ValidationError(
                "A user with this email already exists."
            )
        return normalized

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("password_confirm"):
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        from django.db import IntegrityError, transaction
        from django.utils.text import slugify
        from apps.organizations.models import Organization
        from apps.roles_permissions.models import Role, UserRole
        from apps.subscriptions.models import Plan, OrganizationSubscription

        org_name = validated_data.pop("organization_name")
        slug = slugify(org_name)

        # Ensure unique slug
        base_slug = slug or "org"
        counter = 1
        while Organization.objects.filter(slug=slug).exists():
            slug = f"{base_slug}-{counter}"
            counter += 1

        try:
            with transaction.atomic():
                org = Organization.objects.create(
                    name=org_name,
                    slug=slug,
                    verification_status=Organization.VerificationStatus.DRAFT,
                    access_status=Organization.AccessStatus.RESTRICTED,
                )

                user = User.objects.create_user(
                    username=validated_data["username"],
                    email=validated_data["email"],
                    password=validated_data["password"],
                    organization=org,
                    role=User.Role.ORG_ADMIN,
                )

                # Set this user as the primary owner of the organization
                org.owner_user = user
                org.save(update_fields=["owner_user"])

                # Assign org_admin role
                org_admin_role = Role.objects.filter(name="org_admin").first()
                if org_admin_role:
                    UserRole.objects.create(user=user, role=org_admin_role)

                # Assign default (free) plan
                default_plan = Plan.objects.filter(is_default=True).first()
                if default_plan:
                    OrganizationSubscription.objects.create(organization=org, plan=default_plan)
        except IntegrityError:
            raise serializers.ValidationError({
                "organization_name": "An organization with this name already exists. Please choose a different organization name."
            })

        return user


class UserSerializer(serializers.ModelSerializer):
    """
    Full user profile including org, role, permissions, and plan features.
    This is returned by /api/auth/me/ and used by the frontend for access control.
    """
    organization_id = serializers.IntegerField(source="organization.id", read_only=True, default=None)
    organization_name = serializers.CharField(source="organization.name", read_only=True, default=None)
    organization_slug = serializers.CharField(source="organization.slug", read_only=True, default=None)
    organization_logo = serializers.SerializerMethodField()
    organization_is_active = serializers.BooleanField(source="organization.is_active", read_only=True, default=True)
    organization_verification_status = serializers.CharField(
        source="organization.verification_status", read_only=True, default=None
    )
    organization_access_status = serializers.CharField(
        source="organization.access_status", read_only=True, default=None
    )
    is_active_member = serializers.SerializerMethodField()
    role_name = serializers.SerializerMethodField()
    role_display_name = serializers.SerializerMethodField()
    org_role_name = serializers.SerializerMethodField()
    org_role_display_name = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    plan_features = serializers.SerializerMethodField()
    plan_name = serializers.SerializerMethodField()
    is_premium = serializers.SerializerMethodField()
    subscription_status = serializers.SerializerMethodField()
    managed_team_ids = serializers.SerializerMethodField()
    assigned_match_ids = serializers.SerializerMethodField()
    profile_picture_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "email", "first_name", "last_name", "phone", "role",
            "is_system_owner", "is_active_member",
            "organization_id", "organization_name", "organization_slug", "organization_logo",
            "organization_is_active",
            "organization_verification_status", "organization_access_status",
            "role_name", "role_display_name",
            "org_role_name", "org_role_display_name",
            "permissions", "plan_features", "plan_name",
            "is_premium", "subscription_status",
            "managed_team_ids", "assigned_match_ids",
            "date_joined",
            "theme",
            "has_pending_email_change", "pending_email",
            "profile_picture_url",
        )
        read_only_fields = fields

    has_pending_email_change = serializers.SerializerMethodField()
    pending_email = serializers.SerializerMethodField()

    def get_has_pending_email_change(self, obj):
        return hasattr(obj, "email_change_request")

    def get_pending_email(self, obj):
        try:
            return obj.email_change_request.pending_email
        except Exception:
            return None

    def get_organization_logo(self, obj):
        if obj.organization and obj.organization.logo:
            request = self.context.get("request")
            if request:
                return request.build_absolute_uri(obj.organization.logo.url)
            return obj.organization.logo.url
        return None

    def get_is_active_member(self, obj):
        """System owners are always considered active regardless of the field value."""
        if obj.is_system_owner:
            return True
        return obj.is_active_member

    def get_role_name(self, obj):
        if obj.is_system_owner:
            return "system_owner"
        try:
            return obj.user_role.role.name
        except Exception:
            return obj.role

    def get_role_display_name(self, obj):
        if obj.is_system_owner:
            return "System Owner"
        try:
            return obj.user_role.role.display_name
        except Exception:
            return obj.get_role_display()

    def get_org_role_name(self, obj):
        """Organization-scoped role — always returns the org role even for system owners."""
        try:
            return obj.user_role.role.name
        except Exception:
            return obj.role if obj.organization_id else None

    def get_org_role_display_name(self, obj):
        """Organization-scoped role display — always returns the org role label."""
        try:
            return obj.user_role.role.display_name
        except Exception:
            return obj.get_role_display() if obj.organization_id else None

    def get_permissions(self, obj):
        return sorted(get_user_permissions(obj))

    def get_plan_features(self, obj):
        return sorted(get_user_plan_features(obj))

    def get_plan_name(self, obj):
        if obj.is_system_owner:
            return "System Owner"
        org = obj.organization
        if not org:
            return None
        try:
            return org.subscription.plan.display_name
        except Exception:
            return None

    def get_is_premium(self, obj):
        if obj.is_system_owner:
            return True
        org = obj.organization
        if not org:
            return False
        try:
            sub = org.subscription
            return sub.is_premium_valid
        except Exception:
            return False

    def get_subscription_status(self, obj):
        """Return subscription status: active, inactive, expired, or None."""
        if obj.is_system_owner:
            return "active"
        org = obj.organization
        if not org:
            return None
        try:
            sub = org.subscription
            sub.check_expiry()
            return sub.status
        except Exception:
            return None

    def get_managed_team_ids(self, obj):
        """Return list of team IDs this user manages, or null if unrestricted."""
        if obj.is_system_owner:
            return None
        try:
            role_name = obj.user_role.role.name
        except Exception:
            return []
        if role_name in ("org_admin", "competition_manager", "system_owner"):
            return None  # unrestricted
        if role_name == "team_manager":
            from apps.roles_permissions.models import TeamManagerAssignment
            return list(
                TeamManagerAssignment.objects.filter(user=obj)
                .values_list("team_id", flat=True)
            )
        return []

    def get_assigned_match_ids(self, obj):
        """Return list of match IDs assigned to this user, or null if unrestricted."""
        if obj.is_system_owner:
            return None
        try:
            role_name = obj.user_role.role.name
        except Exception:
            return []
        if role_name in ("org_admin", "competition_manager"):
            return None  # unrestricted
        if role_name == "analyst":
            from apps.roles_permissions.models import AnalystAssignment
            return list(
                AnalystAssignment.objects.filter(user=obj)
                .values_list("match_id", flat=True)
            )
        if role_name == "referee":
            from apps.roles_permissions.models import RefereeAssignment
            return list(
                RefereeAssignment.objects.filter(user=obj)
                .values_list("match_id", flat=True)
            )
        return []

    def get_profile_picture_url(self, obj):
        if obj.is_system_owner or not obj.profile_picture:
            return None
        request = self.context.get("request")
        if request:
            return request.build_absolute_uri(obj.profile_picture.url)
        return obj.profile_picture.url


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Allows users to update their own profile fields (email is changed via verification flow)."""

    class Meta:
        model = User
        fields = (
            "first_name", "last_name", "phone",
            "theme",
        )

    def update(self, instance, validated_data):
        return super().update(instance, validated_data)


class PasswordChangeSerializer(serializers.Serializer):
    """Validates old password and sets new password."""

    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, validators=[validate_password])
    new_password_confirm = serializers.CharField(write_only=True)

    def validate_old_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate(self, attrs):
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError(
                {"new_password_confirm": "New passwords do not match."}
            )
        return attrs


class EmailChangeInitiateSerializer(serializers.Serializer):
    """Validates the new email for an email change request."""
    new_email = serializers.EmailField()

    def validate_new_email(self, value):
        normalized = normalize_email(value)
        user = self.context["request"].user
        if normalized == normalize_email(user.email):
            raise serializers.ValidationError("This is already your current email.")
        if User.objects.exclude(pk=user.pk).filter(email=normalized).exists():
            raise serializers.ValidationError("This email is already in use.")
        return normalized


class EmailChangeVerifySerializer(serializers.Serializer):
    """Validates the verification code."""
    code = serializers.CharField(max_length=6, min_length=6)


class ForgotPasswordSerializer(serializers.Serializer):
    """Accepts the email address for password-reset request."""
    email = serializers.EmailField()


class VerifyResetCodeSerializer(serializers.Serializer):
    """Validates the 6-digit verification code for password reset."""
    email = serializers.EmailField()
    code = serializers.CharField(max_length=6, min_length=6)


class ResendResetCodeSerializer(serializers.Serializer):
    """Accepts the email to resend a password-reset code."""
    email = serializers.EmailField()


class ResetPasswordSerializer(serializers.Serializer):
    """Validates the verified reset token and new password pair."""
    reset_token = serializers.CharField()
    new_password = serializers.CharField(min_length=8, write_only=True)
    new_password_confirm = serializers.CharField(min_length=8, write_only=True)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError({"new_password_confirm": "Passwords do not match."})
        return attrs
