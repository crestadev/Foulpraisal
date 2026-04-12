"""
Public web API views — unauthenticated, read-only access to published matches and teams.

All queries are delegated to the service layer in ``services/``.
Views are thin — they map HTTP → service call → serializer → response.

Every org-scoped view reads ``self.kwargs["org_slug"]`` from the URL.
"""

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import generics, serializers as drf_serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.organizations.models import Organization
from apps.contact.models import ContactRequest
from .serializers import PublicMatchSerializer, PublicTeamSerializer
from .services.public_match_service import (
    public_match_qs, live_matches, completed_matches,
    upcoming_fixtures, all_public_matches, search_matches,
    home_aggregation, public_team_ids,
)
from .services.public_team_service import (
    listed_teams, featured_teams, search_teams,
    team_public_matches, team_stats,
)


# ── helpers ──────────────────────────────────────────────────────────

class OrgScopedMixin:
    """Extract org_slug from URL kwargs for org-scoped views."""

    @property
    def org_slug(self):
        return self.kwargs.get("org_slug")


# ── Org Info ─────────────────────────────────────────────────────────


class PublicOrgInfoSerializer(drf_serializers.ModelSerializer):
    logo_url = drf_serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = ["id", "name", "slug", "logo_url"]

    def get_logo_url(self, obj):
        if obj.logo:
            request = self.context.get("request")
            return request.build_absolute_uri(obj.logo.url) if request else obj.logo.url
        return None


class PublicOrgInfoView(APIView):
    """GET /api/public/<org_slug>/info/ — public org metadata (name, logo)."""
    permission_classes = [AllowAny]

    def get(self, request, org_slug):
        org = get_object_or_404(
            Organization.objects.filter(is_active=True),
            slug=org_slug,
        )
        return Response(PublicOrgInfoSerializer(org, context={"request": request}).data)


class PublicOrgDirectoryView(APIView):
    """GET /api/public/orgs/ — list all orgs that have at least one public match."""
    permission_classes = [AllowAny]
    PAGE_SIZE = 12

    def get(self, request):
        org_ids = (
            public_match_qs()
            .values_list("organization_id", flat=True)
            .distinct()
        )
        orgs = Organization.objects.filter(id__in=org_ids, is_active=True).order_by("name")

        # Search filter
        search = request.query_params.get("search", "").strip()
        if search:
            orgs = orgs.filter(name__icontains=search)

        # Pagination
        total = orgs.count()
        page = max(int(request.query_params.get("page", 1)), 1)
        start = (page - 1) * self.PAGE_SIZE
        page_qs = orgs[start : start + self.PAGE_SIZE]
        total_pages = max(1, -(-total // self.PAGE_SIZE))  # ceil division

        return Response({
            "results": PublicOrgInfoSerializer(page_qs, many=True, context={"request": request}).data,
            "count": total,
            "page": page,
            "total_pages": total_pages,
        })


# ── Public Contact ───────────────────────────────────────────────────

# Categories exposed to public guests
PUBLIC_ORG_CATEGORIES = [
    {"value": "general_inquiry", "label": "General Inquiry"},
    {"value": "match_info", "label": "Match Information"},
    {"value": "partnership", "label": "Partnership / Sponsorship"},
    {"value": "media", "label": "Media Inquiry"},
    {"value": "other", "label": "Other"},
]

PUBLIC_SUPPORT_CATEGORIES = [
    {"value": "technical_bug", "label": "Technical Bug"},
    {"value": "account_problem", "label": "Account Problem"},
    {"value": "feature_request", "label": "Feature Request"},
    {"value": "billing", "label": "Billing Question"},
    {"value": "other_support", "label": "Other"},
]


class PublicOrgContactView(OrgScopedMixin, APIView):
    """
    GET  /api/public/<org_slug>/contact/ — org contact info + categories.
    POST /api/public/<org_slug>/contact/ — submit a guest contact request → ORG_ADMIN.
    """
    permission_classes = [AllowAny]

    def get(self, request, org_slug):
        org = get_object_or_404(Organization.objects.filter(is_active=True), slug=org_slug)
        return Response({
            "org": PublicOrgInfoSerializer(org, context={"request": request}).data,
            "contact_email": org.contact_email or "",
            "contact_phone": org.contact_phone or "",
            "contact_address": org.contact_address or "",
            "categories": PUBLIC_ORG_CATEGORIES,
        })

    def post(self, request, org_slug):
        org = get_object_or_404(Organization.objects.filter(is_active=True), slug=org_slug)
        data = request.data
        errors = {}
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip()
        subject = (data.get("subject") or "").strip()
        category = (data.get("category") or "").strip()
        message = (data.get("message") or "").strip()

        if not name:
            errors["name"] = "Name is required."
        if not email:
            errors["email"] = "Email is required."
        elif "@" not in email:
            errors["email"] = "Enter a valid email address."
        if not subject:
            errors["subject"] = "Subject is required."
        if not category:
            errors["category"] = "Please select a category."
        if not message:
            errors["message"] = "Message is required."
        if errors:
            return Response(errors, status=400)

        contact_req = ContactRequest.objects.create(
            sender_name=name,
            sender_email=email,
            sender_organization=org,
            target_type=ContactRequest.TargetType.ORG_ADMIN,
            category=category,
            subject=subject,
            message=message,
        )

        # Email notification (non-blocking)
        try:
            from apps.contact.views import _send_contact_notification
            _send_contact_notification(contact_req)
        except Exception:
            pass

        return Response(
            {"detail": "Your message has been sent. The organisation will get back to you soon."},
            status=201,
        )


class PublicPlatformContactView(APIView):
    """
    GET  /api/public/contact/ — Foulpraisal support info + categories.
    POST /api/public/contact/ — submit a guest contact request → PRODUCT_SUPPORT.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        support = getattr(settings, "FOULPRAISAL_SUPPORT", {})
        return Response({
            "support_email": support.get("email", ""),
            "support_phone": support.get("phone", ""),
            "support_whatsapp": support.get("whatsapp", ""),
            "categories": PUBLIC_SUPPORT_CATEGORIES,
        })

    def post(self, request):
        data = request.data
        errors = {}
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip()
        subject = (data.get("subject") or "").strip()
        category = (data.get("category") or "").strip()
        message = (data.get("message") or "").strip()

        if not name:
            errors["name"] = "Name is required."
        if not email:
            errors["email"] = "Email is required."
        elif "@" not in email:
            errors["email"] = "Enter a valid email address."
        if not subject:
            errors["subject"] = "Subject is required."
        if not category:
            errors["category"] = "Please select a category."
        if not message:
            errors["message"] = "Message is required."
        if errors:
            return Response(errors, status=400)

        contact_req = ContactRequest.objects.create(
            sender_name=name,
            sender_email=email,
            target_type=ContactRequest.TargetType.PRODUCT_SUPPORT,
            category=category,
            subject=subject,
            message=message,
        )

        try:
            from apps.contact.views import _send_contact_notification
            _send_contact_notification(contact_req)
        except Exception:
            pass

        return Response(
            {"detail": "Your message has been sent. We'll get back to you soon."},
            status=201,
        )


# ── List / Detail ────────────────────────────────────────────────────


class PublicMatchListView(OrgScopedMixin, generics.ListAPIView):
    """GET /api/public/<org_slug>/matches/ — list all published matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return all_public_matches(
            org_slug=self.org_slug,
            search=self.request.query_params.get("search"),
            status=self.request.query_params.get("status"),
            team_id=self.request.query_params.get("team"),
        )


class PublicMatchDetailView(OrgScopedMixin, APIView):
    """GET /api/public/<org_slug>/matches/<pk>/ — single published match detail.

    Uses the public_match_detail_service to assemble event-derived data.
    Both live and upload matches use the same pipeline: confirmed events
    are the source of truth for stats and timeline.
    """
    permission_classes = [AllowAny]

    def get(self, request, org_slug, pk):
        from .services.public_match_detail_service import assemble_public_match_detail

        try:
            match = public_match_qs(org_slug).get(pk=pk)
        except Exception:
            return Response({"detail": "Not found."}, status=404)
        return Response(assemble_public_match_detail(match, request=request))


# ── Aggregated Home ──────────────────────────────────────────────────


class PublicHomeView(OrgScopedMixin, APIView):
    """GET /api/public/<org_slug>/home/ — aggregated data for the org home page."""
    permission_classes = [AllowAny]

    def get(self, request, org_slug):
        agg = home_aggregation(org_slug)
        ctx = {"request": request}
        ft = featured_teams(limit=8, org_slug=org_slug)

        return Response({
            "live": PublicMatchSerializer(agg["live"], many=True, context=ctx).data,
            "results": PublicMatchSerializer(agg["results"], many=True, context=ctx).data,
            "upcoming": PublicMatchSerializer(agg["upcoming"], many=True, context=ctx).data,
            "featured_teams": PublicTeamSerializer(ft, many=True, context=ctx).data,
            "counts": {
                **agg["counts"],
                "total_teams": public_team_ids(org_slug).count(),
            },
        })


# ── Live / Results / Fixtures ────────────────────────────────────────


class PublicLiveView(OrgScopedMixin, generics.ListAPIView):
    """GET /api/public/<org_slug>/live/ — currently live public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer
    pagination_class = None  # live matches are always few

    def get_queryset(self):
        return live_matches(self.org_slug)


class PublicResultsView(OrgScopedMixin, generics.ListAPIView):
    """GET /api/public/<org_slug>/results/ — completed public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return completed_matches(
            org_slug=self.org_slug,
            team_id=self.request.query_params.get("team"),
            date_from=self.request.query_params.get("from"),
            date_to=self.request.query_params.get("to"),
        )


class PublicFixturesView(OrgScopedMixin, generics.ListAPIView):
    """GET /api/public/<org_slug>/fixtures/ — upcoming scheduled public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicMatchSerializer

    def get_queryset(self):
        return upcoming_fixtures(
            org_slug=self.org_slug,
            team_id=self.request.query_params.get("team"),
        )


# ── Teams ────────────────────────────────────────────────────────────


class PublicTeamListView(OrgScopedMixin, generics.ListAPIView):
    """GET /api/public/<org_slug>/teams/ — list teams from this org's public matches."""
    permission_classes = [AllowAny]
    serializer_class = PublicTeamSerializer

    def get_queryset(self):
        return listed_teams(
            org_slug=self.org_slug,
            search=self.request.query_params.get("search"),
        )


class PublicTeamDetailView(OrgScopedMixin, generics.RetrieveAPIView):
    """GET /api/public/<org_slug>/teams/<pk>/ — single team detail + public matches + stats."""
    permission_classes = [AllowAny]
    serializer_class = PublicTeamSerializer

    MATCHES_PAGE_SIZE = 10

    def get_queryset(self):
        return listed_teams(org_slug=self.org_slug)

    def retrieve(self, request, *args, **kwargs):
        team = self.get_object()
        team_data = self.get_serializer(team).data

        matches_qs = team_public_matches(team, org_slug=self.org_slug)

        # Stats use full queryset (not paginated)
        stats, form = team_stats(team, matches_qs=matches_qs)
        team_data["stats"] = stats
        team_data["form"] = form

        # Paginate matches
        page = int(request.query_params.get("page", 1))
        page_size = self.MATCHES_PAGE_SIZE
        total = matches_qs.count()
        start = (page - 1) * page_size
        page_qs = matches_qs[start:start + page_size]

        team_data["matches"] = PublicMatchSerializer(
            page_qs, many=True, context={"request": request},
        ).data
        team_data["matches_count"] = total
        team_data["matches_page"] = page
        team_data["matches_total_pages"] = max(1, -(-total // page_size))  # ceil div

        return Response(team_data)


# ── Search ───────────────────────────────────────────────────────────


class PublicSearchView(OrgScopedMixin, APIView):
    """GET /api/public/<org_slug>/search/?q=... — search matches and teams."""
    permission_classes = [AllowAny]

    def get(self, request, org_slug):
        q = request.query_params.get("q", "").strip()
        if not q or len(q) < 2:
            return Response({"matches": [], "teams": []})

        ctx = {"request": request}
        return Response({
            "matches": PublicMatchSerializer(
                search_matches(q, org_slug=org_slug), many=True, context=ctx,
            ).data,
            "teams": PublicTeamSerializer(
                search_teams(q, org_slug=org_slug), many=True, context=ctx,
            ).data,
        })
