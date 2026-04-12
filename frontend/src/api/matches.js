import http from "./http";

export const listMatches = (scope, filters = {}) => {
  const params = scope ? { scope, ...filters } : { ...filters };
  return http.get("/matches/", { params });
};

export const getDashboardSummary = () => http.get("/matches/dashboard/summary/");

export const createMatch = (formData) =>
  http.post("/matches/create/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const manualCreateMatch = (data) =>
  http.post("/matches/manual-create/", data);

export const listAvailableMatches = () => http.get("/matches/available/");

export const attachUpload = (matchId, formData) =>
  http.post(`/matches/${matchId}/attach-upload/`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const getMatch = (id) => http.get(`/matches/${id}/`);

export const updateMatch = (id, data) => http.patch(`/matches/${id}/update/`, data);

export const deleteMatch = (id) => http.delete(`/matches/${id}/delete/`);

export const getPlayerLabels = (matchId) => http.get(`/matches/${matchId}/labels/`);

export const savePlayerLabels = (matchId, labels) =>
  http.post(`/matches/${matchId}/labels/`, labels);

export const importLiveData = (matchId) =>
  http.post(`/matches/${matchId}/import-live/`);

export const publishMatch = (id, data) =>
  http.patch(`/matches/${id}/publish/`, data);

export const transitionWorkflow = (matchId, targetState) =>
  http.post(`/roles/workflow/${matchId}/transition/`, { target_state: targetState });

// Publication Requests
export const listPublicationRequests = () => http.get("/matches/publication-requests/");
export const createPublicationRequest = (matchId, reason, requestedVisibility = "public") =>
  http.post("/matches/publication-requests/", { match: matchId, reason, requested_visibility: requestedVisibility });
export const getPublicationRequestCount = () => http.get("/matches/publication-requests/count/");
export const reviewPublicationRequest = (id, action) =>
  http.post(`/matches/publication-requests/${id}/review/`, { action });

// Match Events (unified event system)
export const listMatchEvents = (matchId) => http.get(`/matches/${matchId}/events/`);
export const createMatchEvent = (matchId, data) => http.post(`/matches/${matchId}/events/`, data);
export const updateMatchEvent = (matchId, eventId, data) => http.patch(`/matches/${matchId}/events/${eventId}/`, data);
export const deleteMatchEvent = (matchId, eventId) => http.delete(`/matches/${matchId}/events/${eventId}/`);
