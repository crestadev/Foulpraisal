import http from "./http";

export async function listPlayers(teamId) {
  const res = await http.get(`/api/teams/${teamId}/players/`);
  return res.data;
}

export async function createPlayer(teamId, payload) {
  const res = await http.post(`/api/teams/${teamId}/players/`, payload);
  return res.data;
}
