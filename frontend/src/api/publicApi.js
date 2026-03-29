/**
 * Public web API — unauthenticated access to published matches and teams.
 * Uses a plain axios instance (no JWT interceptors).
 */
import axios from "axios";

const publicHttp = axios.create({
  baseURL: "/api/public",
  headers: { "Content-Type": "application/json" },
});

export const listPublicMatches = (params) => publicHttp.get("/matches/", { params });
export const getPublicMatch = (id) => publicHttp.get(`/matches/${id}/`);
export const listPublicTeams = (params) => publicHttp.get("/teams/", { params });
export const getPublicTeam = (id) => publicHttp.get(`/teams/${id}/`);
