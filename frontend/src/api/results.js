import http from "./http";

export async function getResults(matchId) {
  const res = await http.get(`/api/matches/${matchId}/results/`);
  return res.data;
}
