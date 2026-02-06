// src/pages/app/UploadMode.jsx
import { useEffect, useRef, useState, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../components/AuthProvider";
import useTeamsMap from "../../hooks/useTeamsMap";

import {
  listMatches,
  getMatchMedia,
  uploadMatchMedia,
  importMatchMediaURL,
  startProcessing,
  getProcessingStatus,
} from "../../api/matches";

import { getResults } from "../../api/results";
import { getPlayerStats } from "../../api/playerStats";
import { listMatchIncidents, createManualIncident, updateIncidentClip } from "../../api/incidents";

import ReviewModal from "../../components/review/ReviewModal";

export default function UploadMode() {
  const { user } = useAuth();
  const role = user?.role;

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const { teamsMap } = useTeamsMap();

  // Permissions
  const canManage = role === "ORG_ADMIN" || role === "MANAGER";
  const canCreateReview = role === "ORG_ADMIN" || role === "REFEREE" || role === "ANALYST";
  const isOrgAdmin = role === "ORG_ADMIN";

  // Match selection
  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState("");

  // Media
  const [media, setMedia] = useState([]);
  const [selectedMediaId, setSelectedMediaId] = useState(null);
  const fileRef = useRef(null);

  // Processing
  const [proc, setProc] = useState(null);

  // Results
  const [results, setResults] = useState(null);

  // Player Stats
  const [playerStats, setPlayerStats] = useState([]);
  const [statsLoading, setStatsLoading] = useState(false);

  // Incidents (for this match)
  const [incidents, setIncidents] = useState([]);

  // Review modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewMode, setReviewMode] = useState("MANUAL_CREATE"); // MANUAL_CREATE | INCIDENT_REVIEW
  const [selectedIncident, setSelectedIncident] = useState(null);

  // Messages
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Computed
  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === Number(matchId)),
    [matches, matchId]
  );

  const selectedMedia = useMemo(() => {
    if (!selectedMediaId) return null;
    return media.find((m) => m.id === Number(selectedMediaId)) || null;
  }, [media, selectedMediaId]);

  const selectedMediaUrl = useMemo(() => {
    if (!selectedMedia) return null;
    return selectedMedia.file_url || selectedMedia.external_url || null;
  }, [selectedMedia]);

  // Load matches on mount
  useEffect(() => {
    listMatches()
      .then((data) => {
        setMatches(data);
        // Check for match param in URL
        const urlMatchId = searchParams.get("match");
        if (urlMatchId && data.some((m) => m.id === Number(urlMatchId))) {
          setMatchId(urlMatchId);
        }
      })
      .catch(() => setErr("Failed to load matches"));
  }, [searchParams]);

  // Load match data when matchId changes
  useEffect(() => {
    if (!matchId) {
      setMedia([]);
      setProc(null);
      setResults(null);
      setPlayerStats([]);
      setIncidents([]);
      return;
    }

    const mid = Number(matchId);
    setErr("");
    setMsg("");

    // Load media
    getMatchMedia(mid)
      .then((data) => {
        setMedia(data);
        if (data.length && !selectedMediaId) {
          setSelectedMediaId(data[0].id);
        }
      })
      .catch(() => setMedia([]));

    // Load processing status
    getProcessingStatus(mid)
      .then(setProc)
      .catch(() => setProc(null));

    // Load results
    getResults(mid)
      .then(setResults)
      .catch(() => setResults(null));

    // Load player stats
    setStatsLoading(true);
    getPlayerStats(mid)
      .then(setPlayerStats)
      .catch(() => setPlayerStats([]))
      .finally(() => setStatsLoading(false));

    // Load incidents
    listMatchIncidents(mid)
      .then(setIncidents)
      .catch(() => setIncidents([]));

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // Media actions
  function clickUpload() {
    if (!canManage) return setErr("Permission denied");
    fileRef.current?.click();
  }

  async function onPickFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErr("");
    setMsg("Uploading...");
    try {
      await uploadMatchMedia(Number(matchId), file);
      setMsg("Upload complete");
      const data = await getMatchMedia(Number(matchId));
      setMedia(data);
      if (data.length && !selectedMediaId) {
        setSelectedMediaId(data[0].id);
      }
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Upload failed");
      setMsg("");
    } finally {
      e.target.value = "";
    }
  }

  async function onImportURL() {
    if (!canManage) return setErr("Permission denied");
    const url = prompt("Paste video URL:");
    if (!url) return;

    setErr("");
    setMsg("Importing URL...");
    try {
      await importMatchMediaURL(Number(matchId), url);
      setMsg("Imported URL");
      const data = await getMatchMedia(Number(matchId));
      setMedia(data);
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Import failed");
      setMsg("");
    }
  }

  // Processing actions
  async function onStartProcessing() {
    if (!canManage) return setErr("Permission denied");
    setErr("");
    setMsg("Starting AI tracking...");
    try {
      await startProcessing(Number(matchId));
      setMsg("Processing started - tracking players...");
      const data = await getProcessingStatus(Number(matchId));
      setProc(data);
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Failed to start processing");
      setMsg("");
    }
  }

  async function onRefreshProcessing() {
    setErr("");
    setMsg("");
    try {
      const data = await getProcessingStatus(Number(matchId));
      setProc(data);
      
      // Also refresh results if processing completed
      if (data?.job?.status === "SUCCESS") {
        const resData = await getResults(Number(matchId));
        setResults(resData);
      }
    } catch {
      setProc(null);
    }
  }

  // Auto-poll processing status when job is active
  useEffect(() => {
    if (!proc?.job || !["QUEUED", "RUNNING"].includes(proc.job.status)) {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const data = await getProcessingStatus(Number(matchId));
        setProc(data);
        
        // Stop polling and load results when complete
        if (data?.job?.status === "SUCCESS") {
          clearInterval(interval);
          const resData = await getResults(Number(matchId));
          setResults(resData);
          setMsg("Tracking complete!");
        } else if (data?.job?.status === "FAILED") {
          clearInterval(interval);
          setErr(data?.job?.error_message || "Processing failed");
        }
      } catch (e) {
        console.error("Poll error:", e);
      }
    }, 2000); // Poll every 2 seconds

    return () => clearInterval(interval);
  }, [proc?.job?.status, matchId]);

  // Incidents refresh
  async function loadIncidents() {
    if (!matchId) return;
    try {
      const data = await listMatchIncidents(Number(matchId));
      setIncidents(data);
    } catch {
      setIncidents([]);
    }
  }

  // Review modal handlers
  function openManualReview() {
    if (!canCreateReview) {
      return setErr("Permission denied for manual review");
    }
    if (!selectedMedia || !selectedMediaUrl) {
      return setErr("Select a media item with a playable URL first");
    }
    setErr("");
    setMsg("");
    setReviewMode("MANUAL_CREATE");
    setSelectedIncident(null);
    setReviewOpen(true);
  }

  function openIncidentReview(inc) {
    setErr("");
    setMsg("");
    setReviewMode("INCIDENT_REVIEW");
    setSelectedIncident(inc);
    setReviewOpen(true);
  }

  const incidentVideoRefData = useMemo(() => {
    if (reviewMode === "MANUAL_CREATE") {
      return selectedMediaUrl ? { type: "UPLOAD", media_url: selectedMediaUrl } : null;
    }
    const vr = selectedIncident?.video_ref;
    if (!vr) return null;
    if (vr.ref_type === "HLS_DVR") return { type: "HLS_DVR", hls_url: vr.hls_url };
    if (vr.ref_type === "UPLOAD") return { type: "UPLOAD", media_url: vr.media_url };
    return null;
  }, [reviewMode, selectedIncident, selectedMediaUrl]);

  const initialClip = useMemo(() => {
    if (reviewMode === "INCIDENT_REVIEW" && selectedIncident) {
      return {
        startMs: selectedIncident.clip_start_ms,
        endMs: selectedIncident.clip_end_ms,
        baseMs: selectedIncident.event_time_ms,
      };
    }
    return null;
  }, [reviewMode, selectedIncident]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xl font-semibold">Upload Mode</div>
          <div className="text-sm text-gray-500 mt-1">
            Post-match workflow: upload video, create incidents visually, process & analyze
          </div>
        </div>
        {selectedMatch && (
          <button
            onClick={() => navigate(`/app/matches/${matchId}`)}
            className="h-10 rounded-md border bg-white px-4 text-sm hover:bg-gray-50"
          >
            ← Match Overview
          </button>
        )}
      </div>

      {(err || msg) && (
        <div
          className={[
            "rounded-lg border p-3 text-sm",
            err ? "border-red-300 bg-red-50" : "border-green-300 bg-green-50",
          ].join(" ")}
        >
          {err || msg}
        </div>
      )}

      <div className="grid grid-cols-12 gap-6">
        {/* LEFT COLUMN: Match selector + Media */}
        <div className="col-span-12 lg:col-span-5 space-y-6">
          {/* Match Selector */}
          <section className="rounded-xl border bg-white p-6">
            <div className="text-base font-medium mb-4">Select Match</div>
            <select
              className="h-11 w-full rounded-md border px-3 bg-white text-sm"
              value={matchId}
              onChange={(e) => setMatchId(e.target.value)}
            >
              <option value="">Select a match...</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.id} — {teamsMap[m.home_team] || m.home_team} vs{" "}
                  {teamsMap[m.away_team] || m.away_team}
                </option>
              ))}
            </select>
            {selectedMatch && (
              <div className="mt-3 text-sm text-gray-600">
                <div>
                  <span className="font-medium">Venue:</span> {selectedMatch.venue}
                </div>
                <div>
                  <span className="font-medium">Date:</span>{" "}
                  {new Date(selectedMatch.match_date).toLocaleString()}
                </div>
                <div>
                  <span className="font-medium">Status:</span>{" "}
                  <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">{selectedMatch.status}</span>
                </div>
              </div>
            )}
          </section>

          {/* Media List */}
          <section className="rounded-xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-base font-medium">Media Files</div>
              <div className="flex gap-2">
                <button
                  onClick={onImportURL}
                  className="h-9 rounded-md border bg-white px-3 text-sm disabled:opacity-50"
                  disabled={!canManage || !matchId}
                >
                  Import URL
                </button>
                <button
                  onClick={clickUpload}
                  className="h-9 rounded-md bg-[#0A4C8A] text-white px-3 text-sm disabled:opacity-50"
                  disabled={!canManage || !matchId}
                >
                  Upload File
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={onPickFile}
                />
              </div>
            </div>

            {!matchId ? (
              <div className="text-sm text-gray-500 py-4">Select a match to view media</div>
            ) : media.length === 0 ? (
              <div className="text-sm text-gray-500 py-4">No media uploaded yet</div>
            ) : (
              <div className="space-y-2">
                {media.map((m) => {
                  const active = Number(selectedMediaId) === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-3 cursor-pointer transition-all ${
                        active ? "border-[#0A4C8A] bg-blue-50" : "hover:bg-gray-50"
                      }`}
                      onClick={() => setSelectedMediaId(m.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-medium truncate">
                          {m.original_name || `Media ${m.id}`}
                        </div>
                        <span className="text-xs rounded bg-gray-100 px-2 py-0.5">
                          {m.file_url ? "UPLOAD" : "URL"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Incidents for this match */}
          <section className="rounded-xl border bg-white overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <div className="text-base font-medium">Incidents</div>
              <button
                onClick={loadIncidents}
                className="h-8 rounded-md border bg-white px-3 text-xs"
                disabled={!matchId}
              >
                Refresh
              </button>
            </div>

            {!matchId ? (
              <div className="px-4 py-6 text-sm text-gray-500">Select a match</div>
            ) : incidents.length === 0 ? (
              <div className="px-4 py-6 text-sm text-gray-500">
                No incidents yet. Use Manual Review to create.
              </div>
            ) : (
              <div className="max-h-[300px] overflow-auto">
                {incidents.slice(0, 10).map((i) => (
                  <div key={i.id} className="px-4 py-3 border-t text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">#{i.id} • {i.incident_type}</span>
                      <span className="text-xs rounded bg-gray-100 px-2 py-0.5">{i.status}</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      {i.source} • t={i.event_time_seconds}s
                    </div>
                    <button
                      onClick={() => openIncidentReview(i)}
                      className="mt-2 h-8 rounded-md bg-[#0A4C8A] text-white px-3 text-xs disabled:opacity-50"
                      disabled={!i.video_ref}
                    >
                      Review
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Preview + Actions */}
        <div className="col-span-12 lg:col-span-7 space-y-6">
          {/* Video Preview */}
          <section className="rounded-xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-base font-medium">Video Preview</div>
              <span className="text-xs rounded-full bg-gray-100 px-3 py-1">
                {selectedMedia ? `Media #${selectedMedia.id}` : "No selection"}
              </span>
            </div>

            {selectedMediaUrl ? (
              <video
                className="w-full rounded-lg border bg-black aspect-video"
                controls
                src={selectedMediaUrl}
              />
            ) : (
              <div className="rounded-lg border bg-gray-50 p-8 text-center text-sm text-gray-500">
                Select a media file to preview
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={openManualReview}
                className="h-10 flex-1 rounded-md bg-[#FF6A2B] text-white text-sm disabled:opacity-50"
                disabled={!canCreateReview || !selectedMediaUrl}
              >
                Manual Review (Visual Clip Selection)
              </button>
            </div>

            <div className="text-xs text-gray-500">
              Select IN/OUT points visually on the video to create an incident for review.
            </div>
          </section>

          {/* Processing Panel */}
          <section className="rounded-xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-base font-medium">AI Player Tracking</div>
              <div className="flex gap-2">
                <button
                  onClick={onRefreshProcessing}
                  className="h-9 rounded-md border bg-white px-3 text-sm"
                  disabled={!matchId}
                >
                  Refresh
                </button>
                <button
                  onClick={onStartProcessing}
                  className="h-9 rounded-md bg-[#FF6A2B] text-white px-3 text-sm disabled:opacity-50"
                  disabled={!canManage || !matchId || proc?.job?.status === "RUNNING"}
                >
                  {proc?.job?.status === "RUNNING" ? "Processing..." : "Start Tracking"}
                </button>
              </div>
            </div>

            <div className="rounded-lg border bg-gray-50 p-4 text-sm">
              {proc ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Status:</span>
                    <span className={`rounded px-2 py-0.5 text-xs ${
                      proc.job?.status === "SUCCESS" ? "bg-green-100 text-green-700" :
                      proc.job?.status === "RUNNING" ? "bg-blue-100 text-blue-700" :
                      proc.job?.status === "FAILED" ? "bg-red-100 text-red-700" :
                      "bg-gray-100"
                    }`}>
                      {proc.job?.status || "—"}
                    </span>
                  </div>
                  
                  {/* Progress bar */}
                  {proc.job?.status === "RUNNING" && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span>Progress</span>
                        <span>{proc.job?.progress || 0}%</span>
                      </div>
                      <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-[#0A4C8A] transition-all duration-500"
                          style={{ width: `${proc.job?.progress || 0}%` }}
                        />
                      </div>
                    </div>
                  )}
                  
                  {/* Tracking results summary */}
                  {proc.tracking && (
                    <div className="pt-2 border-t space-y-1">
                      <div className="font-medium text-xs text-gray-600">Tracking Results:</div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>Players tracked: <span className="font-semibold">{proc.tracking.total_tracks}</span></div>
                        <div>Detections: <span className="font-semibold">{proc.tracking.total_detections}</span></div>
                        <div>Video FPS: <span className="font-semibold">{proc.tracking.video_fps}</span></div>
                        <div>Time: <span className="font-semibold">{Number(proc.tracking.processing_time_sec).toFixed(1)}s</span></div>
                      </div>
                    </div>
                  )}
                  
                  {proc.job?.error_message && (
                    <div className="text-red-600 text-xs pt-2 border-t">
                      <span className="font-medium">Error:</span> {proc.job.error_message}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-gray-500">
                  No processing job yet. Click "Start Tracking" to analyze player movements.
                </div>
              )}
            </div>
          </section>

          {/* Results Panel */}
          <section className="rounded-xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-base font-medium">Tracking Results</div>
              <span className={`text-xs rounded-full px-3 py-1 ${
                results?.result_status === "READY" ? "bg-green-100 text-green-700" :
                results?.result_status === "PENDING" ? "bg-yellow-100 text-yellow-700" :
                results?.result_status === "FAILED" ? "bg-red-100 text-red-700" :
                "bg-gray-100 text-gray-700"
              }`}>
                {results?.result_status || "NONE"}
              </span>
            </div>

            {results?.tracking ? (
              <div className="space-y-4">
                {/* Aggregate stats */}
                <div className="grid grid-cols-4 gap-3">
                  <ResultCard 
                    title="Players Tracked" 
                    value={results.tracking.total_tracks || 0} 
                  />
                  <ResultCard 
                    title="Total Distance" 
                    value={`${Number(results.tracking.aggregate?.total_distance_m || 0).toFixed(0)}m`} 
                  />
                  <ResultCard 
                    title="Avg Duration" 
                    value={`${Number(results.tracking.aggregate?.avg_track_duration_sec || 0).toFixed(0)}s`} 
                  />
                  <ResultCard 
                    title="Video Frames" 
                    value={results.tracking.total_frames || 0} 
                  />
                </div>

                {/* Track details table */}
                {results.tracking.tracks && results.tracking.tracks.length > 0 && (
                  <div className="rounded-lg border overflow-hidden">
                    <div className="grid grid-cols-6 bg-gray-50 px-3 py-2 text-xs font-medium">
                      <div>Track ID</div>
                      <div>Duration</div>
                      <div>Distance</div>
                      <div>Avg Speed</div>
                      <div>Max Speed</div>
                      <div>Sprints</div>
                    </div>
                    {results.tracking.tracks.slice(0, 10).map((t, idx) => (
                      <div key={t.track_id || idx} className="grid grid-cols-6 px-3 py-2 text-xs border-t">
                        <div className="font-medium">#{t.track_id}</div>
                        <div className="text-gray-600">{Number(t.duration_sec || 0).toFixed(1)}s</div>
                        <div className="text-gray-600">{Number(t.distance_m || 0).toFixed(0)}m</div>
                        <div className="text-gray-600">{Number(t.avg_speed_mps || 0).toFixed(1)} m/s</div>
                        <div className="text-gray-600">{Number(t.max_speed_mps || 0).toFixed(1)} m/s</div>
                        <div className="text-gray-600">{t.sprints || 0}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border bg-gray-50 p-4 text-sm text-gray-500">
                No tracking results yet. Start processing to analyze player movements.
              </div>
            )}
          </section>

          {/* Player Stats Panel */}
          <section className="rounded-xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-base font-medium">Player Statistics</div>
              <span className="text-xs rounded-full bg-blue-100 text-blue-700 px-3 py-1">
                Track-based (manual mapping needed)
              </span>
            </div>

            {statsLoading ? (
              <div className="text-sm text-gray-500">Loading...</div>
            ) : playerStats.length === 0 ? (
              <div className="rounded-lg border bg-gray-50 p-4 text-sm text-gray-500">
                No player stats yet. After tracking, map track IDs to players for detailed stats.
              </div>
            ) : (
              <div className="rounded-lg border overflow-hidden">
                <div className="grid grid-cols-7 bg-gray-50 px-3 py-2 text-xs font-medium">
                  <div className="col-span-2">Player</div>
                  <div>Team</div>
                  <div>Minutes</div>
                  <div>Distance</div>
                  <div>Avg Speed</div>
                  <div>Sprints</div>
                </div>
                {playerStats.slice(0, 6).map((s) => (
                  <div key={s.id} className="grid grid-cols-7 px-3 py-2 text-xs border-t">
                    <div className="col-span-2 font-medium truncate">{s.player_name}</div>
                    <div className="text-gray-600 truncate">{s.team_name}</div>
                    <div className="text-gray-600">{Number(s.minutes_played).toFixed(0)}</div>
                    <div className="text-gray-600">{Number(s.distance_m).toFixed(0)}m</div>
                    <div className="text-gray-600">{Number(s.avg_speed_mps).toFixed(1)} m/s</div>
                    <div className="text-gray-600">{s.sprints}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Review Modal */}
      <ReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={
          reviewMode === "MANUAL_CREATE"
            ? "Manual Review (Visual Clip Selection)"
            : `Review Incident #${selectedIncident?.id || ""}`
        }
        videoRefData={incidentVideoRefData}
        initialClip={initialClip}
        onSaveClip={async ({ clip_start_ms, clip_end_ms, event_time_ms }) => {
          if (reviewMode === "MANUAL_CREATE") {
            if (!selectedMedia) throw new Error("No selected media");
            await createManualIncident(Number(matchId), {
              incident_type: "MANUAL_REVIEW",
              event_time_ms,
              clip_start_ms,
              clip_end_ms,
              media_id: selectedMedia.id,
              payload: { note: "Visual selection (upload mode)" },
            });
            await loadIncidents();
            setReviewOpen(false);
            setMsg("Incident created from visual selection");
            return;
          }

          if (reviewMode === "INCIDENT_REVIEW" && selectedIncident) {
            const updated = await updateIncidentClip(selectedIncident.id, {
              clip_start_ms,
              clip_end_ms,
              event_time_ms,
            });
            setSelectedIncident(updated);
            await loadIncidents();
            setMsg("Clip window updated");
          }
        }}
        onDecision={null}
        decisionDisabled={true}
        runDetectorDisabled={true}
      />
    </div>
  );
}

function ResultCard({ title, value }) {
  return (
    <div className="rounded-lg border bg-gray-50 p-4">
      <div className="text-xs text-gray-500">{title}</div>
      <div className="text-xl font-semibold mt-1">{value}</div>
    </div>
  );
}
