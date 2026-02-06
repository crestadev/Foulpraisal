import http from "./http";

export async function listTeams() {
  const res = await http.get("/api/teams/");
  return res.data;
}

export async function createTeam(payload) {
  const res = await http.post("/api/teams/", payload);
  return res.data;
}
