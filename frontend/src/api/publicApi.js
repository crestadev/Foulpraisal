/**
 * Public web API — unauthenticated access to published matches and teams.
 * Uses a plain axios instance (no JWT interceptors).
 */
import axios from "axios";

const publicHttp = axios.create({
  baseURL: "/api/public",
  headers: { "Content-Type": "application/json" },
});

// Aggregated home data
export const getPublicHome = () => publicHttp.get("/home/");

// Categorised lists
export const listPublicLive = () => publicHttp.get("/live/");
export const listPublicResults = (params) => publicHttp.get("/results/", { params });
export const listPublicFixtures = (params) => publicHttp.get("/fixtures/", { params });

// Full match list + detail
export const listPublicMatches = (params) => publicHttp.get("/matches/", { params });
export const getPublicMatch = (id) => publicHttp.get(`/matches/${id}/`);

// Teams
export const listPublicTeams = (params) => publicHttp.get("/teams/", { params });
export const getPublicTeam = (id) => publicHttp.get(`/teams/${id}/`);

// Search
export const searchPublic = (q) => publicHttp.get("/search/", { params: { q } });
