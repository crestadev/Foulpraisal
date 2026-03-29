import http from "./http";

export const listMatches = () => http.get("/matches/");

export const getDashboardSummary = () => http.get("/matches/dashboard/summary/");

export const createMatch = (formData) =>
  http.post("/matches/create/", formData, {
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
