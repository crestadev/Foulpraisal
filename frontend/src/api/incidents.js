import http from "./http";

/**
 * List all incidents for the user's organisation.
 * Supports optional query params: match_id, status, source, incident_type
 */
export async function listOrgIncidents(params = {}) {
  const res = await http.get("/api/incidents/", { params });
  return res.data;
}

/**
 * List incidents for a specific match.
 */
export async function listMatchIncidents(matchId) {
  const res = await http.get(`/api/matches/${matchId}/incidents/`);
  return res.data;
}

/**
 * Create a manual incident for a match.
 */
export async function createManualIncident(matchId, payload) {
  const res = await http.post(`/api/matches/${matchId}/incidents/manual/`, payload);
  return res.data;
}

/**
 * Override incident status (decision).
 */
export async function overrideIncident(incidentId, payload) {
  const res = await http.patch(`/api/incidents/${incidentId}/override/`, payload);
  return res.data;
}

/**
 * Update incident clip window.
 */
export async function updateIncidentClip(incidentId, payload) {
  const res = await http.patch(`/api/incidents/${incidentId}/clip/`, payload);
  return res.data;
}
