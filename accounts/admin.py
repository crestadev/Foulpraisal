from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.urls import reverse
from django.utils.http import urlsafe_base64_encode
from django.utils.encoding import force_bytes

from .models import Organisation, UserProfile

from .models import PremiumUpgradeRequest

@admin.register(PremiumUpgradeRequest)
class PremiumUpgradeRequestAdmin(admin.ModelAdmin):
    list_display = ("organisation", "status", "requested_by", "created_at")
    list_filter = ("status",)
    search_fields = ("organisation__name", "requested_by__username")

@admin.register(Organisation)
class OrganisationAdmin(admin.ModelAdmin):
    list_display = ("name", "plan", "created_at")
    list_filter = ("plan",)
    search_fields = ("name",)


class UserProfileInline(admin.StackedInline):
    model = UserProfile
    can_delete = False
    extra = 0


admin.site.unregister(User)

@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    inlines = [UserProfileInline]
    list_display = ("username", "email", "is_active", "is_staff", "get_org", "get_plan")
    list_select_related = ("profile__organisation",)
    actions = ["generate_invite_link"]

    def get_org(self, obj):
        if hasattr(obj, "profile") and obj.profile.organisation:
            return obj.profile.organisation.name
        return "-"
    get_org.short_description = "Organisation"

    def get_plan(self, obj):
        if hasattr(obj, "profile") and obj.profile.organisation:
            return obj.profile.organisation.plan
        return "-"
    get_plan.short_description = "Plan"

    @admin.action(description="Generate invite link (activate via password set)")
    def generate_invite_link(self, request, queryset):
        for user in queryset:
            uidb64 = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            path = reverse("accept_invite", kwargs={"uidb64": uidb64, "token": token})
            invite_url = request.build_absolute_uri(path)

            messages.success(
                request,
                f"Invite for {user.username}: {invite_url}"
            )
