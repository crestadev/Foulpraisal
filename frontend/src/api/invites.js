import http from "./http";

export async function sendInvite(payload) {
  const res = await http.post("/api/org/invite/", payload);
  return res.data;
}
