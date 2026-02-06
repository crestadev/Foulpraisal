# core/services/incident_service.py
"""
Incident service for managing incidents and video references.
"""
import logging
from django.utils import timezone
from django.db import transaction

logger = logging.getLogger(__name__)


class IncidentService:
    """Service for incident operations."""

    @staticmethod
    def create_manual_incident(match, user, data):
        """
        Create a manual incident from Upload Mode.
        
        Args:
            match: Match instance
            user: User who flagged the incident
            data: Dict with incident data (label, priority, notes, media_id, start_ms, end_ms)
            
        Returns:
            tuple: (success, incident_or_error)
        """
        from core.models import Incident, IncidentVideoRef, MatchMedia  # Avoid circular imports
        
        try:
            with transaction.atomic():
                # Create incident
                incident = Incident.objects.create(
                    match=match,
                    label=data.get("label", "Manual Incident"),
                    status="PENDING",
                    priority=data.get("priority", "MEDIUM"),
                    source="MANUAL",
                    notes=data.get("notes", ""),
                    flagged_by=user,
                    flagged_at=timezone.now(),
                    clip_start_ms=data.get("start_ms"),
                    clip_end_ms=data.get("end_ms"),
                )

                # Create video reference if media_id provided
                media_id = data.get("media_id")
                if media_id:
                    try:
                        media = MatchMedia.objects.get(id=media_id, match=match)
                        IncidentVideoRef.objects.create(
                            incident=incident,
                            ref_type="UPLOAD",
                            media=media,
                            start_ms=data.get("start_ms", 0),
                            end_ms=data.get("end_ms"),
                        )
                    except MatchMedia.DoesNotExist:
                        logger.warning(f"Media {media_id} not found for incident")

                # Create video reference for stream config if provided
                stream_config_id = data.get("stream_config_id")
                if stream_config_id:
                    from core.models import StreamConfig
                    try:
                        stream_config = StreamConfig.objects.get(id=stream_config_id, match=match)
                        IncidentVideoRef.objects.create(
                            incident=incident,
                            ref_type="HLS_DVR",
                            stream_config=stream_config,
                            start_ms=data.get("start_ms", 0),
                            end_ms=data.get("end_ms"),
                        )
                    except StreamConfig.DoesNotExist:
                        logger.warning(f"StreamConfig {stream_config_id} not found for incident")

                logger.info(f"Created manual incident {incident.id} for match {match.id}")
                return True, incident

        except Exception as e:
            logger.error(f"Failed to create manual incident: {e}")
            return False, str(e)

    @staticmethod
    def create_live_incident(match, live_event, user):
        """
        Create an incident from a live event (FLAG event from referee).
        
        Args:
            match: Match instance
            live_event: LiveEvent instance (FLAG type)
            user: User who triggered the event
            
        Returns:
            tuple: (success, incident_or_error)
        """
        from core.models import Incident, IncidentVideoRef, StreamConfig
        
        try:
            with transaction.atomic():
                payload = live_event.payload or {}
                
                # Create incident
                incident = Incident.objects.create(
                    match=match,
                    label=payload.get("label", "Live Flag"),
                    status="PENDING",
                    priority=payload.get("priority", "HIGH"),
                    source="LIVE",
                    notes=payload.get("notes", ""),
                    flagged_by=user,
                    flagged_at=timezone.now(),
                    clip_start_ms=live_event.stream_time_ms,
                )

                # Create video reference to stream if available
                stream_config = StreamConfig.objects.filter(match=match).first()
                if stream_config and live_event.stream_time_ms:
                    # Default clip: 10 seconds before flag to 5 seconds after
                    start_ms = max(0, live_event.stream_time_ms - 10000)
                    end_ms = live_event.stream_time_ms + 5000
                    
                    IncidentVideoRef.objects.create(
                        incident=incident,
                        ref_type="HLS_DVR",
                        stream_config=stream_config,
                        start_ms=start_ms,
                        end_ms=end_ms,
                    )

                logger.info(f"Created live incident {incident.id} from event {live_event.id}")
                return True, incident

        except Exception as e:
            logger.error(f"Failed to create live incident: {e}")
            return False, str(e)

    @staticmethod
    def update_incident_verdict(incident, user, data):
        """
        Update incident review verdict.
        
        Args:
            incident: Incident instance
            user: User making the review
            data: Dict with status, reviewer_verdict, notes
            
        Returns:
            tuple: (success, incident_or_error)
        """
        try:
            if "status" in data:
                incident.status = data["status"]
            if "reviewer_verdict" in data:
                incident.reviewer_verdict = data["reviewer_verdict"]
            if "notes" in data:
                incident.notes = data["notes"]
            
            incident.reviewed_at = timezone.now()
            incident.save()

            logger.info(f"Updated incident {incident.id} verdict to {incident.status}")
            return True, incident

        except Exception as e:
            logger.error(f"Failed to update incident verdict: {e}")
            return False, str(e)

    @staticmethod
    def update_incident_clip(incident, data):
        """
        Update incident clip boundaries.
        
        Args:
            incident: Incident instance
            data: Dict with clip_start_ms, clip_end_ms
            
        Returns:
            tuple: (success, incident_or_error)
        """
        try:
            if "clip_start_ms" in data:
                incident.clip_start_ms = data["clip_start_ms"]
            if "clip_end_ms" in data:
                incident.clip_end_ms = data["clip_end_ms"]
            
            incident.save()

            # Also update associated video refs
            from core.models import IncidentVideoRef
            video_refs = IncidentVideoRef.objects.filter(incident=incident)
            for ref in video_refs:
                if "clip_start_ms" in data and data["clip_start_ms"] is not None:
                    ref.start_ms = data["clip_start_ms"]
                if "clip_end_ms" in data and data["clip_end_ms"] is not None:
                    ref.end_ms = data["clip_end_ms"]
                ref.save()

            logger.info(f"Updated incident {incident.id} clip boundaries")
            return True, incident

        except Exception as e:
            logger.error(f"Failed to update incident clip: {e}")
            return False, str(e)

    @staticmethod
    def get_incidents_for_match(match, filters=None):
        """
        Get incidents for a match with optional filtering.
        
        Args:
            match: Match instance
            filters: Optional dict with status, priority, source, video_type
            
        Returns:
            QuerySet of Incident objects
        """
        from core.models import Incident
        
        queryset = Incident.objects.filter(match=match).select_related(
            "flagged_by"
        ).prefetch_related(
            "incidentvideoref_set__media",
            "incidentvideoref_set__stream_config"
        ).order_by("-flagged_at")

        filters = filters or {}
        
        if "status" in filters and filters["status"]:
            queryset = queryset.filter(status=filters["status"])
        
        if "priority" in filters and filters["priority"]:
            queryset = queryset.filter(priority=filters["priority"])
        
        if "source" in filters and filters["source"]:
            queryset = queryset.filter(source=filters["source"])
        
        # Filter by video type (UPLOAD vs HLS_DVR)
        if "video_type" in filters and filters["video_type"]:
            video_type = filters["video_type"]
            if video_type == "UPLOAD":
                queryset = queryset.filter(incidentvideoref__ref_type="UPLOAD")
            elif video_type == "LIVE":
                queryset = queryset.filter(incidentvideoref__ref_type="HLS_DVR")

        return queryset.distinct()
