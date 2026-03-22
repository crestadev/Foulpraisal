from django.contrib import admin
from .models import Plan, PlanFeature, PlanFeatureMapping, OrganizationSubscription, SubscriptionHistory


class PlanFeatureMappingInline(admin.TabularInline):
    model = PlanFeatureMapping
    extra = 1


@admin.register(Plan)
class PlanAdmin(admin.ModelAdmin):
    list_display = ("name", "display_name", "price", "is_default", "is_active")
    list_filter = ("is_active", "is_default")
    inlines = [PlanFeatureMappingInline]


@admin.register(PlanFeature)
class PlanFeatureAdmin(admin.ModelAdmin):
    list_display = ("codename", "name")
    search_fields = ("codename", "name")


@admin.register(OrganizationSubscription)
class OrganizationSubscriptionAdmin(admin.ModelAdmin):
    list_display = ("organization", "plan", "status", "started_at", "expires_at")
    list_filter = ("status", "plan")


@admin.register(SubscriptionHistory)
class SubscriptionHistoryAdmin(admin.ModelAdmin):
    list_display = ("organization", "plan", "action", "changed_by", "created_at")
    list_filter = ("action",)
