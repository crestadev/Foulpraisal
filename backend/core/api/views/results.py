# core/api/views/results.py
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404

from core.models import Match, MatchResult, OrganisationMember
from core.api.serializers.results import MatchResultSerializer


class MatchResultsView(APIView):
    """Get results for a match including tracking data."""
    permission_classes = [IsAuthenticated]

    def get(self, request, match_id):
        membership = OrganisationMember.objects.get(user=request.user)
        match = get_object_or_404(Match, id=match_id, organisation=membership.organisation)

        res, _ = MatchResult.objects.get_or_create(match=match)
        
        # Extract tracking-specific data if available
        tracking_data = None
        if res.summary_json and 'tracking' in res.summary_json:
            tracking = res.summary_json['tracking']
            tracking_data = {
                'total_tracks': tracking.get('total_tracks', 0),
                'total_detections': tracking.get('total_detections', 0),
                'processing_time_sec': tracking.get('processing_time_sec', 0),
                'video_fps': tracking.get('video_fps', 30),
                'total_frames': tracking.get('total_frames', 0),
                'tracks': tracking.get('tracks', []),
                'aggregate': tracking.get('aggregate', {}),
                'timestamp': tracking.get('timestamp', '')
            }
        
        return Response({
            "match_id": match.id,
            "analysis_mode": match.analysis_mode,
            "result_status": match.result_status,
            "result": MatchResultSerializer(res).data,
            "tracking": tracking_data
        })
