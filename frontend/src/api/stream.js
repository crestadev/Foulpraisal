import http from "./http";

export async function getStreamConfig(matchId) {
  const res = await http.get(`/api/matches/${matchId}/stream/config/`);
  return res.data;
}

export async function saveStreamConfig(matchId, payload) {
  const res = await http.post(`/api/matches/${matchId}/stream/config/`, payload);
  return res.data;
}

export async function connectStream(matchId) {
  const res = await http.post(`/api/matches/${matchId}/stream/connect/`);
  return res.data;
}

export async function getStreamStatus(matchId) {
  const res = await http.get(`/api/matches/${matchId}/stream/status/`);
  return res.data;
}
