"""
Live Mode constants — configurable trigger window and processing stages.
"""

# ── Trigger window defaults ──────────────────────────────────────────────
PRE_TRIGGER_SECONDS = 8
POST_TRIGGER_SECONDS = 2

# Minimum rolling buffer the frontend should maintain (seconds)
MIN_BUFFER_SECONDS = PRE_TRIGGER_SECONDS  # = 8

# ── Trim Review constants ───────────────────────────────────────────────
TRIM_MIN_SECONDS = 3
TRIM_DEFAULT_SECONDS = 10
TRIM_MAX_SECONDS = 20
TRIM_CONTEXT_SECONDS = 60

# ── Processing progress stage ranges (percent) ─────────────────────────
STAGE_UPLOADING = (1, 20)       # locating / receiving recording
STAGE_ASSEMBLING = (21, 40)     # extracting clip via ffmpeg
STAGE_TRANSCODING = (41, 60)    # validating clip (strict)
STAGE_INFERENCE = (61, 90)      # running AI inference
STAGE_FINALIZING = (91, 100)    # storing results
