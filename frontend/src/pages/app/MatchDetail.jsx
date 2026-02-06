// src/pages/app/MatchDetail.jsx
import { useEffect, useRef, useState, useMemo } from "react";
import { Link, useParams } from "react-router-dom";

import { useAuth } from "../../components/AuthProvider";
import useTeamsMap from "../../hooks/useTeamsMap";
import useMatch from "../../hooks/useMatch";

import {
  getMatchMedia,
  uploadMatchMedia,
  importMatchMediaURL,
  startProcessing,
  getProcessingStatus,
  getLiveEvents,
} from "../../api/matches";

import { getResults, createMockResults } from "../../api/results";
import { getPlayerStats, mockPlayerStats } from "../../api/playerStats";

import ReviewModal from "../../components/review/ReviewModal";
import {
  listIncidents,
  createManualIncident,
  overrideIncident,
  updateIncidentClip,
} from "../../api/incidents";

export default function MatchDetail() {
  const { id } = useParams();
  const matchId = Number(id);

  const { user } = useAuth();
  const role = user?.role;

  const { teamsMap } = useTeamsMap();
  const { match } = useMatch(matchId);

  const canManage = role === "ORG_ADMIN" || role === "MANAGER";
  const canRefereeDecide = role === "ORG_ADMIN" || role === "REFEREE"; // decisions + clip edits
  const canCreateReview = role === "ORG_ADMIN" || role === "REFEREE";  // manual review trigger

  const [media, setMedia] = useState([]);
  const [selectedMediaId, setSelectedMediaId] = useState(null);

  const [proc, setProc] = useState(null);

  // live summary (read-only)
  const [live, setLive] = useState({ is_active: false, events: [] });
  const pollRef = useRef(null);
  const lastEventIdRef = useRef(null);

  const [results, setResults] = useState(null);

  const [playerStats, setPlayerStats] = useState([]);
  const [statsLoading, setStatsLoading] = useState(false);

  // incidents
  const [incidents, setIncidents] = useState([]);
  const [selectedIncident, setSelectedIncident] = useState(null);

  // review modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewMode, setReviewMode] = useState("MANUAL_CREATE"); // MANUAL_CREATE | INCIDENT_REVIEW

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const fileRef = useRef(null);

  const selectedMedia = useMemo(() => {
    if (!selectedMediaId) return null;
    return media.find((m) => m.id === Number(selectedMediaId)) || null;
  }, [media, selectedMediaId]);

  const selectedMediaUrl = useMemo(() => {
    if (!selectedMedia) return null;
    return selectedMedia.file_url || selectedMedia.external_url || null;
  }, [selectedMedia]);

  const homeName =
    teamsMap[match?.home_team] ||
    (match?.home_team ? `Team #${match.home_team}` : "Team ?");
  const awayName =
    teamsMap[match?.away_team] ||
    (match?.away_team ? `Team #${match.away_team}` : "Team ?");

  async function loadMedia() {
    const data = await getMatchMedia(matchId);
    setMedia(data);

    // auto select a media if nothing selected
    if (!selectedMediaId && data.length) {
      setSelectedMediaId(data[0].id);
    }
  }

  async function loadProc() {
    try {
      const data = await getProcessingStatus(matchId);
      setProc(data);
    } catch {
      setProc(null);
    }
  }

  async function loadResults() {
    try {
      const data = await getResults(matchId);
      setResults(data);
    } catch {
      setResults(null);
    }
  }

  async function loadPlayerStats() {
    setStatsLoading(true);
    try {
      const rows = await getPlayerStats(matchId);
      setPlayerStats(rows);
    } catch {
      setPlayerStats([]);
    } finally {
      setStatsLoading(false);
    }
  }

  async function loadIncidents() {
    try {
      const rows = await listIncidents(matchId);
      setIncidents(rows);
    } catch {
      setIncidents([]);
    }
  }

  async function loadLive(initial = false) {
    const since = initial ? null : lastEventIdRef.current;
    const data = await getLiveEvents(matchId, since);

    setLive((prev) => {
      const incoming = data.events || [];
      const merged = initial ? incoming : [...prev.events, ...incoming];
      const last = merged.length ? merged[merged.length - 1].id : null;
      if (last) lastEventIdRef.current = last;
      return { is_active: data.is_active, events: merged };
    });
  }

  useEffect(() => {
    setErr("");
    setMsg("");

    loadMedia().catch(() => setErr("Failed to load media"));
    loadProc();
    loadResults();
    loadPlayerStats();
    loadIncidents();
    loadLive(true).catch(() => {});

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // Poll live events every 2s when active (read-only)
  useEffect(() => {
    if (!live.is_active) {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    if (!pollRef.current) {
      pollRef.current = setInterval(() => {
        loadLive(false).catch(() => {});
      }, 2000);
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.is_active]);

  // MEDIA
  function clickUpload() {
    if (!canManage) {
      setErr("Permission denied");
      return;
    }
    fileRef.current?.click();
  }

  async function onPickFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErr("");
    setMsg("Uploading...");
    try {
      await uploadMatchMedia(matchId, file);
      setMsg("Upload complete");
      await loadMedia();
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Upload failed");
      setMsg("");
    } finally {
      e.target.value = "";
    }
  }

  async function onImportURL() {
    if (!canManage) {
      setErr("Permission denied");
      return;
    }
    const url = prompt("Paste video URL:");
    if (!url) return;

    setErr("");
    setMsg("Importing URL...");
    try {
      await importMatchMediaURL(matchId, url);
      setMsg("Imported URL");
      await loadMedia();
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Import failed");
      setMsg("");
    }
  }

  // PROCESSING
  async function onStartProcessing() {
    if (!canManage) return setErr("Permission denied");
    setErr("");
    setMsg("Starting processing...");
    try {
      await startProcessing(matchId);
      setMsg("Processing started");
      await loadProc();
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Failed to start processing");
      setMsg("");
    }
  }

  async function onRefreshProcessing() {
    setErr("");
    setMsg("");
    await loadProc();
  }

  // RESULTS
  async function onMockResults() {
    setErr("");
    setMsg("Generating mock results...");
    try {
      await createMockResults(matchId);
      setMsg("Mock results generated");
      await loadResults();
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Mock results failed");
      setMsg("");
    }
  }

  // PLAYER STATS
  async function onMockPlayerStats() {
    setErr("");
    setMsg("Generating mock player stats...");
    try {
      await mockPlayerStats(matchId);
      setMsg("Mock player stats generated");
      await loadPlayerStats();
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Mock player stats failed");
      setMsg("");
    }
  }

  function openManualReview() {
    if (!canCreateReview) {
      setErr("Only ORG_ADMIN / REFEREE can create manual reviews");
      return;
    }
    if (!selectedMedia || !selectedMediaUrl) {
      setErr("Select a media item with a playable URL first");
      return;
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
    // Incident review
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
      {/* HEADER */}
      <div className="rounded-lg border bg-white p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xl font-medium">
              {homeName} <span className="text-gray-400">vs</span> {awayName}
            </div>

            <div className="mt-2 text-sm text-gray-600">
              <span className="font-medium">Venue:</span> {match?.venue || "-"}
              <span className="mx-2 text-gray-300">|</span>
              <span className="font-medium">Date:</span>{" "}
              {match?.match_date ? new Date(match.match_date).toLocaleString() : "-"}
            </div>

            <div className="mt-3 flex flex-wrap gap-3">
              <Link
                to="/app/live"
                className="h-10 inline-flex items-center rounded-md bg-[#0A4C8A] px-4 text-sm text-white"
              >
                Open Live Panel
              </Link>

              <button
                onClick={openManualReview}
                className="h-10 inline-flex items-center rounded-md bg-[#FF6A2B] px-4 text-sm text-white disabled:opacity-50"
                disabled={!canCreateReview || !selectedMediaUrl}
                title={!canCreateReview ? "Only ORG_ADMIN / REFEREE" : ""}
              >
                Manual Review (Visual)
              </button>

              <button
                onClick={loadIncidents}
                className="h-10 inline-flex items-center rounded-md border bg-white px-4 text-sm"
              >
                Refresh Incidents
              </button>
            </div>

            <div className="mt-2 text-xs text-gray-500">
              Upload Mode: select a media → open Manual Review → set IN/OUT visually → creates an Incident for review.
            </div>
          </div>

          <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-medium">
            {match?.status || "—"}
          </span>
        </div>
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

      {/* GRID: Preview + Incidents */}
      <div className="grid grid-cols-12 gap-6">
        {/* VIDEO PREVIEW (upload mode) */}
        <section className="col-span-7 rounded-lg border bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-base font-medium">Video Preview</div>
            <span className="text-xs rounded-full bg-gray-100 px-3 py-1">
              {selectedMedia ? `Media #${selectedMedia.id}` : "No media selected"}
            </span>
          </div>

          {selectedMediaUrl ? (
            <video className="w-full rounded-lg border bg-black" controls src={selectedMediaUrl} />
          ) : (
            <div className="rounded-lg border bg-gray-50 p-4 text-sm text-gray-600">
              Select a media item below (or upload/import one) to preview.
            </div>
          )}

          <div className="text-xs text-gray-500">
            This preview is for upload-mode files. Live streaming and replay review are handled in Live Panel (WebRTC + HLS DVR).
          </div>
        </section>

        {/* INCIDENTS QUEUE */}
        <section className="col-span-5 rounded-lg border bg-white overflow-hidden">
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <div className="text-base font-medium">Incidents (Review Queue)</div>
            <span className="text-xs text-gray-500">{incidents.length} items</span>
          </div>

          {incidents.length === 0 ? (
            <div className="px-4 py-6 text-sm text-gray-600">
              No incidents yet. Create one using <span className="font-medium">Manual Review</span> (upload mode) or Live triggers (live mode).
            </div>
          ) : (
            <div className="divide-y">
              {incidents.slice(0, 10).map((i) => (
                <div key={i.id} className="px-4 py-3 text-sm">
                  <div className="flex items-center justify-between">
                    <div className="font-medium">
                      #{i.id} • {i.incident_type}
                    </div>
                    <span className="text-xs rounded-full bg-gray-100 px-2 py-1">
                      {i.status}
                    </span>
                  </div>

                  <div className="mt-1 text-xs text-gray-600 flex items-center justify-between">
                    <div>
                      src: <span className="font-medium">{i.source}</span> • t={i.event_time_seconds}s
                    </div>
                    <div className="text-gray-500">
                      {i.video_ref?.ref_type || "NO_VIDEO_REF"}
                    </div>
                  </div>

                  <div className="mt-2 flex gap-2">
                    <button
                      className="h-9 rounded-md bg-[#0A4C8A] px-3 text-xs text-white"
                      onClick={() => openIncidentReview(i)}
                      disabled={!i.video_ref}
                      title={!i.video_ref ? "This incident has no replay reference yet" : ""}
                    >
                      Review
                    </button>

                    <button
                      className="h-9 rounded-md border bg-white px-3 text-xs"
                      onClick={() => setSelectedIncident(i)}
                    >
                      Select
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* LIVE SUMMARY (READ-ONLY) */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-base font-medium">Live Summary</div>
          <span className="text-xs rounded-full bg-gray-100 px-3 py-1">
            {live.is_active ? "ACTIVE" : "INACTIVE"}
          </span>
        </div>

        <div className="text-xs text-gray-600">
          Live controls (camera config, connect, start/stop, override) are handled in{" "}
          <span className="font-medium">Live Panel</span>.
        </div>

        <div className="rounded-lg border overflow-hidden">
          <div className="grid grid-cols-4 bg-gray-50 px-4 py-2 text-xs font-medium">
            <div>ID</div>
            <div>Type</div>
            <div>Time (s)</div>
            <div>Created</div>
          </div>

          {live.events.slice(-6).map((ev) => (
            <div key={ev.id} className="grid grid-cols-4 px-4 py-3 text-sm border-t">
              <div>{ev.id}</div>
              <div className="font-medium">{ev.event_type}</div>
              <div className="text-gray-600">{ev.event_time_seconds}</div>
              <div className="text-gray-600">{new Date(ev.created_at).toLocaleString()}</div>
            </div>
          ))}

          {live.events.length === 0 && (
            <div className="px-4 py-6 text-sm text-gray-600">No live events yet.</div>
          )}
        </div>
      </section>

      {/* MEDIA */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-base font-medium">Media</div>

          <div className="flex gap-3">
            <button
              onClick={onImportURL}
              className="h-10 rounded-md border bg-white px-4 text-sm"
              disabled={!canManage}
              title={!canManage ? "Only ORG_ADMIN / MANAGER" : ""}
            >
              Import URL
            </button>

            <button
              onClick={clickUpload}
              className="h-10 rounded-md bg-[#0A4C8A] px-4 text-sm text-white disabled:opacity-50"
              disabled={!canManage}
              title={!canManage ? "Only ORG_ADMIN / MANAGER" : ""}
            >
              Upload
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

        <div className="rounded-lg border overflow-hidden">
          <div className="grid grid-cols-4 bg-gray-50 px-4 py-2 text-xs font-medium">
            <div>Name</div>
            <div>Type</div>
            <div>Link</div>
            <div>Select</div>
          </div>

          {media.map((m) => {
            const active = Number(selectedMediaId) === m.id;
            const url = m.file_url || m.external_url;
            return (
              <div
                key={m.id}
                className={[
                  "grid grid-cols-4 px-4 py-3 text-sm border-t items-center",
                  active ? "bg-orange-50" : "",
                ].join(" ")}
              >
                <div className="truncate">{m.original_name || `Media ${m.id}`}</div>
                <div className="text-gray-600">{m.file_url ? "UPLOAD" : "URL"}</div>
                <div className="truncate text-blue-600">
                  {url ? (
                    <a href={url} target="_blank" rel="noreferrer">
                      Open
                    </a>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </div>
                <div>
                  <button
                    onClick={() => setSelectedMediaId(m.id)}
                    className={[
                      "h-9 rounded-md px-3 text-xs",
                      active ? "bg-[#0A4C8A] text-white" : "border bg-white",
                    ].join(" ")}
                  >
                    {active ? "Selected" : "Select"}
                  </button>
                </div>
              </div>
            );
          })}

          {media.length === 0 && (
            <div className="px-4 py-6 text-sm text-gray-600">No media uploaded/imported yet.</div>
          )}
        </div>
      </section>

      {/* PROCESSING */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-base font-medium">Processing</div>
          <div className="flex gap-3">
            <button onClick={onRefreshProcessing} className="h-10 rounded-md border bg-white px-4 text-sm">
              Refresh
            </button>
            <button
              onClick={onStartProcessing}
              className="h-10 rounded-md bg-[#FF6A2B] px-4 text-sm text-white disabled:opacity-50"
              disabled={!canManage}
            >
              Start Processing
            </button>
          </div>
        </div>

        <div className="rounded-lg border bg-gray-50 p-4 text-sm">
          {proc ? (
            <div className="space-y-1">
              <div>
                <span className="font-medium">Match Status:</span> {proc.match_status}
              </div>
              <div>
                <span className="font-medium">Job Status:</span> {proc.job.status}
              </div>
              <div>
                <span className="font-medium">Progress:</span> {proc.job.progress}%
              </div>
              {proc.job.error_message && (
                <div className="text-red-600">
                  <span className="font-medium">Error:</span> {proc.job.error_message}
                </div>
              )}
            </div>
          ) : (
            <div className="text-gray-600">No processing job yet.</div>
          )}
        </div>

        <div className="text-xs text-gray-600">
          AI Controls (UI only):{" "}
          <span className="rounded bg-gray-100 px-2 py-1">Detect Fouls</span>{" "}
          <span className="rounded bg-gray-100 px-2 py-1">Track Players</span>{" "}
          <span className="rounded bg-gray-100 px-2 py-1">Generate Report</span>{" "}
          <span className="ml-2 text-gray-500">(disabled until AI sprint)</span>
        </div>
      </section>

      {/* PLAYER STATS */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-base font-medium">Player Stats</div>

          <div className="flex gap-3">
            <button
              className="h-10 rounded-md bg-gray-200 px-4 text-sm text-gray-500 cursor-not-allowed"
              disabled
              title="AI not integrated yet"
            >
              Generate from AI (Coming Soon)
            </button>

            {role === "ORG_ADMIN" && (
              <button
                onClick={onMockPlayerStats}
                className="h-10 rounded-md bg-[#FF6A2B] px-4 text-sm text-white"
              >
                Generate Mock Stats
              </button>
            )}
          </div>
        </div>

        <div className="text-xs text-gray-600">
          This table will be auto-filled later from player detection + tracking + pose estimation.
        </div>

        <div className="rounded-lg border overflow-hidden">
          <div className="grid grid-cols-9 bg-gray-50 px-4 py-2 text-xs font-medium">
            <div className="col-span-2">Player</div>
            <div>Team</div>
            <div>#</div>
            <div>Min</div>
            <div>Distance (m)</div>
            <div>Avg m/s</div>
            <div>Max m/s</div>
            <div>Sprints</div>
          </div>

          {statsLoading && (
            <div className="px-4 py-6 text-sm text-gray-600">Loading player stats...</div>
          )}

          {!statsLoading &&
            playerStats.map((s) => (
              <div key={s.id} className="grid grid-cols-9 px-4 py-3 text-sm border-t">
                <div className="col-span-2 font-medium">{s.player_name}</div>
                <div className="text-gray-600 truncate">{s.team_name}</div>
                <div className="text-gray-600">{s.jersey_number}</div>
                <div className="text-gray-600">{Number(s.minutes_played).toFixed(0)}</div>
                <div className="text-gray-600">{Number(s.distance_m).toFixed(1)}</div>
                <div className="text-gray-600">{Number(s.avg_speed_mps).toFixed(2)}</div>
                <div className="text-gray-600">{Number(s.max_speed_mps).toFixed(2)}</div>
                <div className="text-gray-600">{s.sprints}</div>
              </div>
            ))}

          {!statsLoading && playerStats.length === 0 && (
            <div className="px-4 py-6 text-sm text-gray-600">
              No player stats yet. (Use “Generate Mock Stats” for demo.)
            </div>
          )}
        </div>
      </section>

      {/* RESULTS */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-base font-medium">Results</div>

          <div className="flex gap-3">
            <button
              className="h-10 rounded-md bg-gray-200 px-4 text-sm text-gray-500 cursor-not-allowed"
              disabled
              title="AI not integrated yet"
            >
              Run AI Analysis (Coming Soon)
            </button>

            {role === "ORG_ADMIN" && (
              <button
                onClick={onMockResults}
                className="h-10 rounded-md bg-[#FF6A2B] px-4 text-sm text-white"
              >
                Generate Mock Results
              </button>
            )}
          </div>
        </div>

        <div className="text-xs text-gray-600">
          Status: <span className="font-semibold">{results?.result_status || "NONE"}</span>{" "}
          • Mode: <span className="font-semibold">{results?.analysis_mode || match?.analysis_mode || "UPLOAD"}</span>
        </div>

        {!results?.result?.summary_json || Object.keys(results.result.summary_json).length === 0 ? (
          <div className="rounded-lg border bg-gray-50 p-4 text-sm text-gray-600">
            No results yet. Upload a video and (later) run AI analysis.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            <ResultCard title="Fouls Detected" value={results.result.summary_json.fouls_detected ?? "-"} />
            <ResultCard title="Cards" value={results.result.summary_json.cards ?? "-"} />
            <ResultCard title="Note" value={results.result.summary_json.note ?? "-"} />

            <div className="col-span-3 rounded-lg border bg-white p-4">
              <div className="text-sm font-medium mb-2">Key Moments</div>
              {(results.result.summary_json.key_moments || []).length === 0 ? (
                <div className="text-sm text-gray-600">No key moments</div>
              ) : (
                <div className="space-y-2">
                  {(results.result.summary_json.key_moments || []).map((k, idx) => (
                    <div key={idx} className="flex justify-between text-sm">
                      <div className="font-medium">{k.type}</div>
                      <div className="text-gray-600">t={k.t}s</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* REVIEW MODAL (Upload + Incident review) */}
      <ReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={
          reviewMode === "MANUAL_CREATE"
            ? "Manual Review (Upload Mode)"
            : `Review Incident #${selectedIncident?.id || ""}`
        }
        videoRefData={incidentVideoRefData}
        initialClip={initialClip}
        onSaveClip={async ({ clip_start_ms, clip_end_ms, event_time_ms }) => {
          // MODE A: Create incident from visual selection (Upload)
          if (reviewMode === "MANUAL_CREATE") {
            if (!selectedMedia) throw new Error("No selected media");

            const created = await createManualIncident(matchId, {
              incident_type: "MANUAL_REVIEW",
              event_time_ms,
              clip_start_ms,
              clip_end_ms,
              media_id: selectedMedia.id,
              payload: { note: "Visual selection (upload mode)" },
            });

            await loadIncidents();
            setSelectedIncident(created);
            setReviewOpen(false);
            return;
          }

          // MODE B: Update clip window on existing incident
          if (reviewMode === "INCIDENT_REVIEW" && selectedIncident) {
            const updated = await updateIncidentClip(selectedIncident.id, {
              clip_start_ms,
              clip_end_ms,
              event_time_ms,
            });

            setSelectedIncident(updated);
            await loadIncidents();
          }
        }}
        onDecision={
          reviewMode === "INCIDENT_REVIEW" && selectedIncident
            ? async (status) => {
                await overrideIncident(selectedIncident.id, {
                  status,
                  override_reason: "Decision from MatchDetail Review",
                });
                await loadIncidents();
              }
            : null
        }
        decisionDisabled={!canRefereeDecide}
      />
    </div>
  );
}

function ResultCard({ title, value }) {
  return (
    <div className="rounded-lg border bg-gray-50 p-4">
      <div className="text-sm text-gray-600">{title}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}
