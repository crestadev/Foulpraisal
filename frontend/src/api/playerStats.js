import http from "./http";

export async function getPlayerStats(matchId) {
  const res = await http.get(`/api/matches/${matchId}/player-stats/`);
  return res.data;
}
