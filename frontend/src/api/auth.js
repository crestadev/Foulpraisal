import http from "./http";

export async function registerOrganisation(payload) {
  const res = await http.post("/api/auth/register/", payload);
  return res.data;
}

export async function login(payload) {
  const res = await http.post("/api/auth/login/", payload);
  return res.data;
}

export async function me() {
  const res = await http.get("/api/auth/me/");
  return res.data;
}
