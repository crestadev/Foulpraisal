# core/api/views/media.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404

from core.models import Match, MatchMedia, OrganisationMember
from core.api.serializers.media import MatchMediaListSerializer, ImportMediaURLSerializer


def _can_manage_match_media(role: str) -> bool:
    """Check if role can upload/import media."""
    return role in ["ORG_ADMIN", "MANAGER"]


class MatchMediaListView(APIView):
    """List media files for a match."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        media = MatchMedia.objects.filter(match=match).order_by("-created_at")
        ser = MatchMediaListSerializer(media, many=True, context={"request": request})
        return Response(ser.data)


class MatchMediaUploadView(APIView):
    """Upload a video file for a match."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_manage_match_media(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        upload = request.FILES.get("file")
        if not upload:
            return Response({"detail": "file is required"}, status=status.HTTP_400_BAD_REQUEST)

        media = MatchMedia.objects.create(
            match=match,
            uploaded_by=request.user,
            file=upload,
            original_name=getattr(upload, "name", ""),
            size_bytes=getattr(upload, "size", None),
        )

        # Update match status to UPLOADED when media exists
        if match.status == "SCHEDULED":
            match.status = "UPLOADED"
            match.save(update_fields=["status"])

        ser = MatchMediaListSerializer(media, context={"request": request})
        return Response(ser.data, status=status.HTTP_201_CREATED)


class MatchMediaImportURLView(APIView):
    """Import a video URL for a match."""
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        if not _can_manage_match_media(membership.role):
            return Response({"detail": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        serializer = ImportMediaURLSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        url = serializer.validated_data["external_url"]

        media = MatchMedia.objects.create(
            match=match,
            uploaded_by=request.user,
            external_url=url,
            original_name=url.split("/")[-1][:255],
        )

        if match.status == "SCHEDULED":
            match.status = "UPLOADED"
            match.save(update_fields=["status"])

        ser = MatchMediaListSerializer(media, context={"request": request})
        return Response(ser.data, status=status.HTTP_201_CREATED)
