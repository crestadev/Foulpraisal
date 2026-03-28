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

export const startSession = (id) =>
  http.post(`/live/sessions/${id}/start/`);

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
