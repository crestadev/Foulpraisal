"""
Live Mode constants — easy to change without refactoring.
"""

# Trigger window defaults (seconds)
PRE_TRIGGER_SECONDS = 8
POST_TRIGGER_SECONDS = 2
MIN_BUFFER_REQUIRED_SECONDS = 8

# ─── LiveSession status choices ────────────────────────────────

SESSION_STATUS_CREATED = "created"
SESSION_STATUS_CONNECTING = "connecting"
SESSION_STATUS_RUNNING = "running"
SESSION_STATUS_STOPPING = "stopping"
SESSION_STATUS_STOPPED = "stopped"
SESSION_STATUS_DEGRADED = "degraded"
SESSION_STATUS_RECONNECTING = "reconnecting"
SESSION_STATUS_FAILED = "failed"

SESSION_STATUS_CHOICES = [
    (SESSION_STATUS_CREATED, "Created"),
    (SESSION_STATUS_CONNECTING, "Connecting"),
    (SESSION_STATUS_RUNNING, "Running"),
    (SESSION_STATUS_STOPPING, "Stopping"),
    (SESSION_STATUS_STOPPED, "Stopped"),
    (SESSION_STATUS_DEGRADED, "Degraded"),
    (SESSION_STATUS_RECONNECTING, "Reconnecting"),
    (SESSION_STATUS_FAILED, "Failed"),
]

# ─── LiveSession source types ──────────────────────────────────

SOURCE_SCREEN = "screen"
SOURCE_CAMERA = "camera"
SOURCE_VIRTUAL_CAMERA = "virtual_camera"
SOURCE_FILE_LIVE = "file_live"
SOURCE_RTSP = "rtsp"

SOURCE_TYPE_CHOICES = [
    (SOURCE_SCREEN, "Screen Capture"),
    (SOURCE_CAMERA, "Camera"),
    (SOURCE_VIRTUAL_CAMERA, "Virtual Camera (DroidCam etc.)"),
    (SOURCE_FILE_LIVE, "Video File (live playback)"),
    (SOURCE_RTSP, "RTSP Stream"),
]

# Browser-side vs server-side source classification
BROWSER_SOURCES = {SOURCE_SCREEN, SOURCE_CAMERA, SOURCE_VIRTUAL_CAMERA, SOURCE_FILE_LIVE}
SERVER_SOURCES = {SOURCE_RTSP}

# ─── Source status (for RTSP and other server-managed sources) ──

SOURCE_STATUS_IDLE = "idle"
SOURCE_STATUS_CONNECTING = "connecting"
SOURCE_STATUS_CONNECTED = "connected"
SOURCE_STATUS_STREAMING = "streaming"
SOURCE_STATUS_DEGRADED = "degraded"
SOURCE_STATUS_RECONNECTING = "reconnecting"
SOURCE_STATUS_DISCONNECTED = "disconnected"
SOURCE_STATUS_FAILED = "failed"

SOURCE_STATUS_CHOICES = [
    (SOURCE_STATUS_IDLE, "Idle"),
    (SOURCE_STATUS_CONNECTING, "Connecting"),
    (SOURCE_STATUS_CONNECTED, "Connected"),
    (SOURCE_STATUS_STREAMING, "Streaming"),
    (SOURCE_STATUS_DEGRADED, "Degraded"),
    (SOURCE_STATUS_RECONNECTING, "Reconnecting"),
    (SOURCE_STATUS_DISCONNECTED, "Disconnected"),
    (SOURCE_STATUS_FAILED, "Failed"),
]

# RTSP defaults
RTSP_RECONNECT_ATTEMPTS = 5
RTSP_RECONNECT_DELAY_SECONDS = 3
RTSP_BUFFER_SEGMENT_SECONDS = 4
RTSP_ROLLING_BUFFER_SEGMENTS = 5  # 20s rolling buffer
RTSP_PREVIEW_INTERVAL_SECONDS = 1

# LiveIncident status choices
INCIDENT_CAPTURING = "capturing"
INCIDENT_UPLOADING = "uploading"
INCIDENT_ASSEMBLING = "assembling_clip"
INCIDENT_TRANSCODING = "transcoding"
INCIDENT_INFERENCE = "running_inference"
INCIDENT_FINALIZING = "finalizing"
INCIDENT_READY = "ready"
INCIDENT_REVIEWED = "reviewed"
INCIDENT_DISMISSED = "dismissed"
INCIDENT_FAILED = "failed"

INCIDENT_STATUS_CHOICES = [
    (INCIDENT_CAPTURING, "Capturing"),
    (INCIDENT_UPLOADING, "Uploading"),
    (INCIDENT_ASSEMBLING, "Assembling Clip"),
    (INCIDENT_TRANSCODING, "Transcoding"),
    (INCIDENT_INFERENCE, "Running Inference"),
    (INCIDENT_FINALIZING, "Finalizing"),
    (INCIDENT_READY, "Ready for Review"),
    (INCIDENT_REVIEWED, "Reviewed"),
    (INCIDENT_DISMISSED, "Dismissed"),
    (INCIDENT_FAILED, "Failed"),
]

# Final decision choices
DECISION_PENDING = "pending"
DECISION_FOUL = "foul"
DECISION_NO_FOUL = "no_foul"
DECISION_DISMISSED = "dismissed"

FINAL_DECISION_CHOICES = [
    (DECISION_PENDING, "Pending"),
    (DECISION_FOUL, "Foul"),
    (DECISION_NO_FOUL, "No Foul"),
    (DECISION_DISMISSED, "Dismissed"),
]

# Review context — where the decision was made
REVIEW_CONTEXT_LIVE = "live"
REVIEW_CONTEXT_POST_LIVE = "post_live"

REVIEW_CONTEXT_CHOICES = [
    (REVIEW_CONTEXT_LIVE, "Live"),
    (REVIEW_CONTEXT_POST_LIVE, "Post-Live"),
]

# Trigger types
TRIGGER_MANUAL = "manual"
TRIGGER_AUTO = "auto"
TRIGGER_MANUAL_TRIM = "manual_trim"

TRIGGER_TYPE_CHOICES = [
    (TRIGGER_MANUAL, "Manual"),
    (TRIGGER_AUTO, "Auto"),
    (TRIGGER_MANUAL_TRIM, "Manual Trim"),
]

# Trim review constraints
TRIM_CONTEXT_SECONDS = 60
TRIM_MIN_DURATION = 3
TRIM_MAX_DURATION = 20
TRIM_DEFAULT_DURATION = 10

# Processing progress ranges (percent)
PROGRESS_UPLOADING = (1, 20)
PROGRESS_ASSEMBLING = (21, 40)
PROGRESS_TRANSCODING = (41, 60)
PROGRESS_INFERENCE = (61, 90)
PROGRESS_FINALIZING = (91, 100)
