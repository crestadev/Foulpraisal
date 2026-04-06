/**
 * Public web API — unauthenticated access to published matches and teams.
 * Uses a plain axios instance (no JWT interceptors).
 * All org-scoped endpoints require an orgSlug parameter.
 */
import axios from "axios";

const publicHttp = axios.create({
  baseURL: "/api/public",
  headers: { "Content-Type": "application/json" },
});

// Platform-level: org directory (paginated, searchable)
export const listPublicOrgs = (params) => publicHttp.get("/orgs/", { params });

// Org info (name, logo, slug)
export const getPublicOrgInfo = (orgSlug) => publicHttp.get(`/${orgSlug}/info/`);

// Aggregated home data
export const getPublicHome = (orgSlug) => publicHttp.get(`/${orgSlug}/home/`);

// Categorised lists
export const listPublicLive = (orgSlug) => publicHttp.get(`/${orgSlug}/live/`);
export const listPublicResults = (orgSlug, params) => publicHttp.get(`/${orgSlug}/results/`, { params });
export const listPublicFixtures = (orgSlug, params) => publicHttp.get(`/${orgSlug}/fixtures/`, { params });

// Full match list + detail
export const listPublicMatches = (orgSlug, params) => publicHttp.get(`/${orgSlug}/matches/`, { params });
export const getPublicMatch = (orgSlug, id) => publicHttp.get(`/${orgSlug}/matches/${id}/`);

// Teams
export const listPublicTeams = (orgSlug, params) => publicHttp.get(`/${orgSlug}/teams/`, { params });
export const getPublicTeam = (orgSlug, id, params) => publicHttp.get(`/${orgSlug}/teams/${id}/`, { params });

// Search
export const searchPublic = (orgSlug, q) => publicHttp.get(`/${orgSlug}/search/`, { params: { q } });

// Contact — org-scoped (→ ORG_ADMIN)
export const getPublicOrgContact = (orgSlug) => publicHttp.get(`/${orgSlug}/contact/`);
export const submitPublicOrgContact = (orgSlug, data) => publicHttp.post(`/${orgSlug}/contact/`, data);

// Contact — platform-level (→ PRODUCT_SUPPORT)
export const getPublicPlatformContact = () => publicHttp.get("/contact/");
export const submitPublicPlatformContact = (data) => publicHttp.post("/contact/", data);
