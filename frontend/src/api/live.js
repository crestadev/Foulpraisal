/**
 * Live Mode API client.
 */
import http from "./http";

// ── Config ──────────────────────────────────────────────────────────────
export const getConfig = () => http.get("/live/config/");

// ── Sessions ────────────────────────────────────────────────────────────
export const getSessions = () => http.get("/live/sessions/");

export const createSession = (data = {}) =>
  http.post("/live/sessions/", data);

export const getSession = (id) =>
  http.get(`/live/sessions/${id}/`);

export const setupTeams = (sessionId, data) =>
  http.post(`/live/sessions/${sessionId}/team-setup/`, data);

export const startSession = (id, { source_type, source_config, match_id } = {}) => {
  const body = {};
  if (source_type) body.source_type = source_type;
  if (source_config) body.source_config = source_config;
  if (match_id) body.match_id = match_id;
  return http.post(`/live/sessions/${id}/start/`, body);
};

export const stopSession = (id, fullRecordingBlob = null) => {
  if (fullRecordingBlob) {
    const fd = new FormData();
    fd.append("full_recording", fullRecordingBlob, "full_recording.webm");
    return http.post(`/live/sessions/${id}/stop/`, fd);
  }
  return http.post(`/live/sessions/${id}/stop/`);
};

export const deleteSession = (id) =>
  http.delete(`/live/sessions/${id}/delete/`);

// ── Heartbeat ───────────────────────────────────────────────────────
export const sendHeartbeat = (sessionId, hasSegment = false) =>
  http.post(`/live/sessions/${sessionId}/heartbeat/`, { has_segment: hasSegment });

// ── Preview frame ───────────────────────────────────────────────────
export const uploadPreviewFrame = (sessionId, frameBlob) => {
  const fd = new FormData();
  fd.append("frame", frameBlob, "preview_frame.jpg");
  return http.post(`/live/sessions/${sessionId}/preview-frame/`, fd);
};

export const getPreviewFrame = (sessionId) =>
  http.get(`/live/sessions/${sessionId}/preview-frame/`);

// ── Preview video segment ───────────────────────────────────────
export const uploadPreviewSegment = (sessionId, segmentBlob) => {
  const fd = new FormData();
  fd.append("segment", segmentBlob, "preview_segment.webm");
  return http.post(`/live/sessions/${sessionId}/preview-segment/`, fd);
};

export const getPreviewSegment = (sessionId) =>
  http.get(`/live/sessions/${sessionId}/preview-segment/`);

// ── Source status ───────────────────────────────────────────────────────
export const getSourceStatus = (sessionId) =>
  http.get(`/live/sessions/${sessionId}/source-status/`);

// ── RTSP ────────────────────────────────────────────────────────────────
export const testRTSPConnection = (rtspUrl) =>
  http.post("/live/rtsp/test/", { rtsp_url: rtspUrl });

// ── Incidents ───────────────────────────────────────────────────────────
export const getSessionIncidents = (sessionId) =>
  http.get(`/live/sessions/${sessionId}/incidents/`);

export const manualTrigger = (sessionId, data = {}) =>
  http.post(`/live/sessions/${sessionId}/manual-trigger/`, data);

export const getIncident = (id) =>
  http.get(`/live/incidents/${id}/`);

export const uploadRecordingSnapshot = (incidentId, snapshotBlob) => {
  const fd = new FormData();
  fd.append("recording_snapshot", snapshotBlob, "recording_snapshot.webm");
  return http.post(`/live/incidents/${incidentId}/upload-snapshot/`, fd);
};

export const reviewIncident = (id, data) =>
  http.post(`/live/incidents/${id}/review/`, data);

export const deleteIncident = (id) =>
  http.delete(`/live/incidents/${id}/delete/`);

// ── Trim Review ─────────────────────────────────────────────────────────
export const getTrimContext = (sessionId, anchorOffset = null) => {
  const params = anchorOffset != null ? { anchor_offset: anchorOffset } : {};
  return http.get(`/live/sessions/${sessionId}/trim-review/context/`, { params });
};

export const analyzeTrim = (sessionId, trimStart, trimEnd, contextStart = 0, recordingSnapshot = null) => {
  const fd = new FormData();
  fd.append("trim_start", trimStart);
  fd.append("trim_end", trimEnd);
  fd.append("context_start", contextStart);
  if (recordingSnapshot) {
    fd.append("recording_snapshot", recordingSnapshot, "context_snapshot.webm");
  }
  return http.post(`/live/sessions/${sessionId}/trim-review/analyze/`, fd);
};

export const saveTrimAsIncident = (sessionId, data) =>
  http.post(`/live/sessions/${sessionId}/trim-review/save/`, data);

export const cleanupTrimReview = (sessionId) =>
  http.post(`/live/sessions/${sessionId}/trim-review/cleanup/`);

// ── Match Events (Timeline) ────────────────────────────────────────
export const getSessionEvents = (sessionId) =>
  http.get(`/live/sessions/${sessionId}/events/`);

export const createEvent = (sessionId, data) =>
  http.post(`/live/sessions/${sessionId}/events/`, data);

export const getEvent = (eventId) =>
  http.get(`/live/events/${eventId}/`);

export const updateEvent = (eventId, data) =>
  http.patch(`/live/events/${eventId}/`, data);

export const deleteEvent = (eventId) =>
  http.delete(`/live/events/${eventId}/`);

// ── Save to Match ───────────────────────────────────────────────────────
export const saveToMatch = (sessionId) =>
  http.post(`/live/sessions/${sessionId}/save-to-match/`);

// ── Watch (spectator) ───────────────────────────────────────────────────
export const getWatchableSessions = () =>
  http.get("/live/watch/");

export const getWatchSession = (sessionId) =>
  http.get(`/live/watch/${sessionId}/`);

export const getWatchSessionEvents = (sessionId) =>
  http.get(`/live/watch/${sessionId}/events/`);

export const getWatchSessionIncidents = (sessionId) =>
  http.get(`/live/watch/${sessionId}/incidents/`);

export const getWatchPreviewSegment = (sessionId) =>
  http.get(`/live/watch/${sessionId}/preview-segment/`);

export const toggleSessionPublic = (sessionId) =>
  http.post(`/live/sessions/${sessionId}/toggle-public/`);

export const setSessionVisibility = (sessionId, visibility) =>
  http.post(`/live/sessions/${sessionId}/toggle-public/`, { visibility });

export const confirmPublish = (sessionId, publish) =>
  http.post(`/live/sessions/${sessionId}/confirm-publish/`, { publish });
