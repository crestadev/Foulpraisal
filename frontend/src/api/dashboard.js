import http from "./http";

export async function getDashboard() {
  const res = await http.get("/api/dashboard/");
  return res.data;
}
