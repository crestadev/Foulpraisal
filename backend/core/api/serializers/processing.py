# core/api/serializers/processing.py
from rest_framework import serializers
from core.models import ProcessingJob


class ProcessingJobSerializer(serializers.ModelSerializer):
    """Serializer for ProcessingJob model."""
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
    """Serializer for simulating job progress (dev/demo)."""
    progress = serializers.IntegerField(min_value=0, max_value=100, required=False)
    status = serializers.ChoiceField(
        choices=["RUNNING", "SUCCESS", "FAILED", "CANCELLED"],
        required=False
    )
    error_message = serializers.CharField(required=False, allow_blank=True)
