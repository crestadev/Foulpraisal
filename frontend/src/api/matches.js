import http from "./http";

// ----- Match CRUD -----
export async function createMatch(payload) {
  const res = await http.post("/api/matches/", payload);
  return res.data;
}

export async function listMatches() {
  const res = await http.get("/api/matches/");
  return res.data;
}

// ----- Media -----
export async function uploadMatchMedia(matchId, file) {
  const form = new FormData();
  form.append("file", file);

  const res = await http.post(`/api/matches/${matchId}/media/upload/`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function importMatchMediaURL(matchId, external_url) {
  const res = await http.post(`/api/matches/${matchId}/media/import-url/`, {
    external_url,
  });
  return res.data;
}

export async function getMatchMedia(matchId) {
  const res = await http.get(`/api/matches/${matchId}/media/`);
  return res.data;
}

// ----- Processing -----
export async function startProcessing(matchId) {
  const res = await http.post(`/api/matches/${matchId}/process/start/`);
  return res.data;
}

export async function getProcessingStatus(matchId) {
  const res = await http.get(`/api/matches/${matchId}/process/status/`);
  return res.data;
}

// ----- Live -----
export async function liveStart(matchId) {
  const res = await http.post(`/api/matches/${matchId}/live/start/`);
  return res.data;
}

export async function liveStop(matchId) {
  const res = await http.post(`/api/matches/${matchId}/live/stop/`);
  return res.data;
}

export async function getLiveEvents(matchId, sinceId = null) {
  const url = sinceId
    ? `/api/matches/${matchId}/live/events/?since_id=${sinceId}`
    : `/api/matches/${matchId}/live/events/`;
  const res = await http.get(url);
  return res.data;
}

export async function addLiveEvent(matchId, payload) {
  const res = await http.post(`/api/matches/${matchId}/live/events/`, payload);
  return res.data;
}
