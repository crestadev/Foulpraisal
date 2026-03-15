import http from "./http";

export const startAnalysis = (matchId) =>
  http.post(`/analysis/${matchId}/start/`);

export const getAnalysisStatus = (jobId) =>
  http.get(`/analysis/${jobId}/status/`);

export const getAnalysisResult = (jobId) =>
  http.get(`/analysis/${jobId}/result/`);

export const cancelAnalysis = (jobId) =>
  http.post(`/analysis/${jobId}/cancel/`);

export const getMatchAnalyses = (matchId) =>
  http.get(`/analysis/match/${matchId}/`);

// ─── Pitch Calibration ───────────────────────────────────────────

export const getCalibration = (matchId) =>
  http.get(`/analysis/calibration/${matchId}/`);

export const saveCalibration = (matchId, data) =>
  http.post(`/analysis/calibration/${matchId}/`, data);

/**
 * Fetch (or generate) a calibration frame URL for the given match.
 * Returns the public image URL string.
 * Pass force=true to regenerate even if a cached frame exists.
 */
export const fetchCalibrationFrame = async (matchId, frameIndex = 0, { force = false } = {}) => {
  const params = new URLSearchParams({ index: frameIndex });
  if (force) params.set("force", "true");
  const { data } = await http.get(`/analysis/frame/${matchId}/?${params}`);
  return data.frame_url;
};
