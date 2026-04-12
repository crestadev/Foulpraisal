"""
Publication service — centralized match visibility / publication rules.

Every visibility change MUST go through this module so that rules are
enforced in exactly one place.
"""
from apps.roles_permissions.permission_service import can_publish_match


# ── validation ────────────────────────────────────────────────────────

VALID_VISIBILITY = {"private", "org_only", "public"}


def validate_visibility(value):
    """Return (ok, error_message)."""
    if value not in VALID_VISIBILITY:
        return False, f"Invalid visibility for matches. Choose from: {sorted(VALID_VISIBILITY)}"
    return True, None


# ── authorization ─────────────────────────────────────────────────────

def user_can_publish(user, match=None):
    """Can *user* change a match's visibility at all?"""
    return can_publish_match(user, match=match)


# ── mutation ──────────────────────────────────────────────────────────

_SENTINEL = object()


def update_publication(match, *, visibility=None, video_is_public=None,
                       ai_annotated_video_is_public=None,
                       ai_stats_is_public=None,
                       scheduled_kickoff=_SENTINEL):
    """
    Apply publication changes to *match* and save.

    Returns list of field names that were actually updated (empty = no-op).
    """
    update_fields = []

    if visibility is not None:
        ok, err = validate_visibility(visibility)
        if not ok:
            raise ValueError(err)
        match.visibility = visibility
        update_fields.append("visibility")

    if video_is_public is not None:
        match.video_is_public = bool(video_is_public)
        update_fields.append("video_is_public")

    if ai_annotated_video_is_public is not None:
        match.ai_annotated_video_is_public = bool(ai_annotated_video_is_public)
        update_fields.append("ai_annotated_video_is_public")

    if ai_stats_is_public is not None:
        match.ai_stats_is_public = bool(ai_stats_is_public)
        update_fields.append("ai_stats_is_public")

    if scheduled_kickoff is not _SENTINEL:
        match.scheduled_kickoff = scheduled_kickoff
        update_fields.append("scheduled_kickoff")

    if update_fields:
        match.save(update_fields=update_fields)

    return update_fields
