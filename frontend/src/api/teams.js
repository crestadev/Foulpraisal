import http from "./http";

// ── Global Teams ──────────────────────────────────────────────────

export const listTeams = (params) => http.get("/matches/teams/", { params });

export const createTeam = (data) => http.post("/matches/teams/", data);

export const getTeam = (id) => http.get(`/matches/teams/${id}/`);

export const getTeamAnalytics = (id) => http.get(`/matches/teams/${id}/analytics/`);

export const getBulkTeamAnalytics = (ids) =>
  http.get("/matches/teams/analytics/bulk/", { params: { ids: ids.join(",") } });

export const updateTeam = (id, data) => http.patch(`/matches/teams/${id}/`, data);

export const deleteTeam = (id) => http.delete(`/matches/teams/${id}/`);

// ── Team Logo ─────────────────────────────────────────────────────

export const uploadTeamLogo = (id, file) => {
  const form = new FormData();
  form.append("logo", file);
  return http.post(`/matches/teams/${id}/logo/`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const removeTeamLogo = (id) => http.delete(`/matches/teams/${id}/logo/`);

// ── Roster Players ────────────────────────────────────────────────

export const listRosterPlayers = (teamId) =>
  http.get(`/matches/teams/${teamId}/players/`);

export const createRosterPlayer = (teamId, data) =>
  http.post(`/matches/teams/${teamId}/players/`, data);

export const updateRosterPlayer = (teamId, playerId, data) =>
  http.patch(`/matches/teams/${teamId}/players/${playerId}/`, data);

export const deleteRosterPlayer = (teamId, playerId) =>
  http.delete(`/matches/teams/${teamId}/players/${playerId}/`);

// ── Match Assignments ─────────────────────────────────────────────

export const getMatchAssignments = (matchId) =>
  http.get(`/matches/${matchId}/assignments/`);

export const saveMatchAssignments = (matchId, data) =>
  http.post(`/matches/${matchId}/assignments/`, data);
