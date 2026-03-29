/**
 * Source type configuration — labels, icons, descriptions, and capabilities.
 * Single source of truth for all source-type UI metadata.
 */

// Source type identifiers matching backend LiveSession.SourceType
export const SOURCE_TYPES = {
  SCREEN: "screen",
  CAMERA: "camera",
  VIRTUAL_CAMERA: "virtual_camera",
  FILE_LIVE: "file_live",
  RTSP: "rtsp",
};

// Ordered list for UI display
export const SOURCE_TYPE_LIST = [
  SOURCE_TYPES.SCREEN,
  SOURCE_TYPES.CAMERA,
  SOURCE_TYPES.VIRTUAL_CAMERA,
  SOURCE_TYPES.FILE_LIVE,
  SOURCE_TYPES.RTSP,
];

// Labels for each source type
export const SOURCE_LABELS = {
  [SOURCE_TYPES.SCREEN]: "Screen Share",
  [SOURCE_TYPES.CAMERA]: "Camera / Webcam",
  [SOURCE_TYPES.VIRTUAL_CAMERA]: "Virtual Camera",
  [SOURCE_TYPES.FILE_LIVE]: "File Playback",
  [SOURCE_TYPES.RTSP]: "RTSP Stream",
};

// Short descriptions for source picker
export const SOURCE_DESCRIPTIONS = {
  [SOURCE_TYPES.SCREEN]: "Share your screen, a window, or a browser tab.",
  [SOURCE_TYPES.CAMERA]: "Use a connected camera or webcam.",
  [SOURCE_TYPES.VIRTUAL_CAMERA]: "Use OBS Virtual Camera, vMix, or similar.",
  [SOURCE_TYPES.FILE_LIVE]: "Play a video file as a simulated live feed.",
  [SOURCE_TYPES.RTSP]: "Connect to an RTSP network stream (IP camera).",
};

// Which sources are captured in the browser vs server
export const BROWSER_SOURCES = [
  SOURCE_TYPES.SCREEN,
  SOURCE_TYPES.CAMERA,
  SOURCE_TYPES.VIRTUAL_CAMERA,
  SOURCE_TYPES.FILE_LIVE,
];

export const SERVER_SOURCES = [
  SOURCE_TYPES.RTSP,
];

/**
 * Check if a source type is browser-captured.
 */
export function isBrowserSource(sourceType) {
  return BROWSER_SOURCES.includes(sourceType);
}

/**
 * Check if a source type is server-captured.
 */
export function isServerSource(sourceType) {
  return SERVER_SOURCES.includes(sourceType);
}

/**
 * Get a human-friendly label for a source type.
 */
export function getSourceLabel(sourceType) {
  return SOURCE_LABELS[sourceType] || sourceType;
}

/**
 * Get the description for a source type.
 */
export function getSourceDescription(sourceType) {
  return SOURCE_DESCRIPTIONS[sourceType] || "";
}

/**
 * Default source config for a type (used in create session form).
 */
export function getDefaultSourceConfig(sourceType) {
  switch (sourceType) {
    case SOURCE_TYPES.CAMERA:
    case SOURCE_TYPES.VIRTUAL_CAMERA:
      return { device_id: "", device_label: "", resolution: "1280x720", framerate: 30 };
    case SOURCE_TYPES.FILE_LIVE:
      return { filename: "" };
    case SOURCE_TYPES.RTSP:
      return { rtsp_url: "", transport: "tcp", reconnect_attempts: 3 };
    default:
      return {};
  }
}

/**
 * Returns true if the source type needs additional configuration before starting.
 */
export function requiresConfig(sourceType) {
  return sourceType === SOURCE_TYPES.RTSP;
}
