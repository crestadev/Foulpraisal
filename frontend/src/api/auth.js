import http from "./http";

export const login = (username, password) =>
  http.post("/auth/login/", { username, password });

export const register = (data) => http.post("/auth/register/", data);

export const getMe = () => http.get("/auth/me/");
