from django.contrib.auth import get_user_model
from rest_framework import serializers
from .models import Organisation, OrganisationMember, Team, Player, Match, OrganisationInvite, MatchMedia, ProcessingJob, LiveEvent, LiveSession
from .models import StreamConfig, Incident, MatchResult
from .models import PlayerStat, IncidentVideoRef

User = get_user_model()


class RegisterOrganisationSerializer(serializers.Serializer):
    organisation_name = serializers.CharField(max_length=255)
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

    def create(self, validated_data):
        organisation = Organisation.objects.create(
            name=validated_data["organisation_name"]
        )

        user = User.objects.create_user(
            username=validated_data["username"],
            email=validated_data["email"],
            password=validated_data["password"],
        )

        OrganisationMember.objects.create(
            user=user,
            organisation=organisation,
            role="ORG_ADMIN",
        )

        return user, organisation
    
class CurrentUserSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    username = serializers.CharField()
    email = serializers.EmailField()
    role = serializers.CharField()
    organisation = serializers.DictField()

class TeamSerializer(serializers.ModelSerializer):
    class Meta:
        model = Team
        fields = ["id", "name", "created_at"]

class PlayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Player
        fields = ["id", "name", "jersey_number", "position"]


class MatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Match
        fields = [
            "id",
            "home_team",
            "away_team",
            "venue",
            "match_date",
            "status",
        ]


class InviteUserSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(
        choices=["MANAGER", "COACH", "REFEREE", "ANALYST"]
    )


class AcceptInviteSerializer(serializers.Serializer):
    token = serializers.UUIDField()
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)


class MatchMediaListSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = MatchMedia
        fields = [
            "id",
            "external_url",
            "file_url",
            "original_name",
            "size_bytes",
            "created_at",
        ]

    def get_file_url(self, obj):
        request = self.context.get("request")
        if obj.file and hasattr(obj.file, "url"):
            return request.build_absolute_uri(obj.file.url) if request else obj.file.url
        return None


class ImportMediaURLSerializer(serializers.Serializer):
    external_url = serializers.URLField()



class ProcessingJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProcessingJob
        fields = [
            "id",
            "job_type",
            "status",
            "progress",
            "error_message",
            "created_at",
            "started_at",
            "finished_at",
        ]


class SimulateJobSerializer(serializers.Serializer):
    progress = serializers.IntegerField(min_value=0, max_value=100, required=False)
    status = serializers.ChoiceField(choices=["RUNNING", "SUCCESS", "FAILED", "CANCELLED"], required=False)
    error_message = serializers.CharField(required=False, allow_blank=True)


class LiveEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = LiveEvent
        fields = ["id", "event_type", "event_time_seconds", "payload", "created_at"]


class CreateLiveEventSerializer(serializers.Serializer):
    event_type = serializers.CharField(max_length=50)
    payload = serializers.JSONField(required=False, default=dict)

    # Option B preferred:
    stream_time_ms = serializers.IntegerField(required=False)

    # Backward compatible fallback:
    event_time_seconds = serializers.IntegerField(required=False, default=0)



class StreamConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = StreamConfig
        fields = ["id", "source_type", "stream_url", "status", "last_error", "updated_at"]


class StreamConfigCreateSerializer(serializers.Serializer):
    source_type = serializers.ChoiceField(choices=["RTSP", "WEBCAM", "URL"])
    stream_url = serializers.URLField(required=False, allow_null=True, allow_blank=True)

class IncidentVideoRefSerializer(serializers.ModelSerializer):
    media_url = serializers.SerializerMethodField()

    class Meta:
        model = IncidentVideoRef
        fields = ["ref_type", "hls_url", "dvr_window_sec", "media", "media_url", "clip_file"]

    def get_media_url(self, obj):
        if not obj.media:
            return None

        req = self.context.get("request")

        # If file upload exists
        if obj.media.file and hasattr(obj.media.file, "url"):
            return req.build_absolute_uri(obj.media.file.url) if req else obj.media.file.url

        # Else external url
        return obj.media.external_url
    
class IncidentClipUpdateSerializer(serializers.Serializer):
    event_time_ms = serializers.IntegerField(required=False)
    clip_start_ms = serializers.IntegerField(required=True)
    clip_end_ms = serializers.IntegerField(required=True)


class IncidentSerializer(serializers.ModelSerializer):
    video_ref = IncidentVideoRefSerializer(read_only=True)

    class Meta:
        model = Incident
        fields = [
            "id",
            "match",
            "source",
            "status",
            "incident_type",
            "event_time_seconds",
            "event_time_ms",
            "clip_start_ms",
            "clip_end_ms",
            "payload",
            "created_at",
            "video_ref",
        ]



class ManualIncidentCreateSerializer(serializers.Serializer):
    incident_type = serializers.CharField()
    event_time_seconds = serializers.IntegerField(required=False)
    event_time_ms = serializers.IntegerField(required=False)

    clip_start_ms = serializers.IntegerField(required=False)
    clip_end_ms = serializers.IntegerField(required=False)

    media_id = serializers.IntegerField(required=False)  # for upload mode
    payload = serializers.JSONField(required=False)


class IncidentOverrideSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["CONFIRMED", "OVERTURNED", "DISMISSED"]
    )
    override_reason = serializers.CharField(required=False, allow_blank=True)


class MatchResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = MatchResult
        fields = ["id", "summary_json", "report_url", "report_file", "created_at", "updated_at"]


class PlayerStatSerializer(serializers.ModelSerializer):
    player_name = serializers.CharField(source="player.name", read_only=True)
    jersey_number = serializers.IntegerField(source="player.jersey_number", read_only=True)
    team_name = serializers.CharField(source="player.team.name", read_only=True)

    class Meta:
        model = PlayerStat
        fields = [
            "id","player","player_name","jersey_number","team_name",
            "minutes_played","distance_m","avg_speed_mps","max_speed_mps",
            "sprints","accelerations","fouls_committed","fouls_suffered",
            "confidence","extra","updated_at"
        ]

