import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";

import { useAuth } from "../../components/AuthProvider";
import useTeamsMap from "../../hooks/useTeamsMap";

import {
  listMatches,
  liveStart,
  liveStop,
  getLiveEvents,
  addLiveEvent,
} from "../../api/matches";

import {
  getStreamConfig,
  saveStreamConfig,
  connectStream,
  getStreamStatus,
} from "../../api/stream";

import {
  listMatchIncidents,
  overrideIncident,
  createManualIncident,
  updateIncidentClip,
} from "../../api/incidents";

import ReviewModal from "../../components/review/ReviewModal";

export default function Live() {
  const { user } = useAuth();
  const role = user?.role;
  const isPremium = user?.organisation?.subscription_plan === "PREMIUM";

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const canLiveControl = role === "ORG_ADMIN" || role === "REFEREE";
  const canConfigure = role === "ORG_ADMIN" || role === "MANAGER";
  const canOverride = role === "ORG_ADMIN" || role === "REFEREE";

  const { teamsMap } = useTeamsMap();

  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState("");

  // stream config/status
  const [cfg, setCfg] = useState(null);
  const [cfgStatus, setCfgStatus] = useState(null);
  const [cfgForm, setCfgForm] = useState({ source_type: "RTSP", stream_url: "" });

  // live events poll
  const [isActive, setIsActive] = useState(false);
  const [events, setEvents] = useState([]);
  const pollLiveRef = useRef(null);
  const lastIdRef = useRef(null);

  // incidents
  const [incidents, setIncidents] = useState([]);
  const [selectedIncident, setSelectedIncident] = useState(null);

  // UI messages
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Option-B timing baseline (until real WebRTC/HLS timing exists)
  const videoRef = useRef(null);
  const fallbackStartMsRef = useRef(null);
  const [displayMs, setDisplayMs] = useState(0);

  // Review modal state
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewMode, setReviewMode] = useState("REVIEW"); // "REVIEW" | "CREATE"
  const [reviewDraft, setReviewDraft] = useState(null); // { startMs, endMs, baseMs }

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === Number(matchId)),
    [matches, matchId]
  );

  // Best-effort HLS DVR url (depends on your StreamConfig fields)
  const hlsDvrUrl =
    cfg?.hls_dvr_url ||
    cfg?.hls_url ||
    cfgStatus?.hls_dvr_url ||
    cfgStatus?.hls_url ||
    null;

  /* ------------------------ Load initial matches ------------------------ */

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

  /* ------------------------ Stream time helper ------------------------ */

  function getStreamTimeMs() {
    const v = videoRef.current;
    if (v && Number.isFinite(v.currentTime) && v.currentTime > 0) {
      return Math.floor(v.currentTime * 1000);
    }
    if (!fallbackStartMsRef.current) fallbackStartMsRef.current = Date.now();
    return Date.now() - fallbackStartMsRef.current;
  }

  // UI clock tick
  useEffect(() => {
    if (!isActive) return;
    const t = setInterval(() => setDisplayMs(getStreamTimeMs()), 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  /* ------------------------ Load match related data ------------------------ */

  async function refreshIncidents(mid) {
    try {
      const inc = await listMatchIncidents(mid);
      setIncidents(inc);

      // keep selected incident fresh if exists
      if (selectedIncident?.id) {
        const next = inc.find((x) => x.id === selectedIncident.id);
        if (next) setSelectedIncident(next);
      }
    } catch {
      setIncidents([]);
    }
  }

  async function loadAll(mid) {
    setErr("");
    setMsg("");

    // stream config + status
    try {
      const [c, s] = await Promise.all([getStreamConfig(mid), getStreamStatus(mid)]);
      setCfg(c);
      setCfgStatus(s);
      setCfgForm({ source_type: c.source_type, stream_url: c.stream_url || "" });
    } catch {
      setCfg(null);
      setCfgStatus(null);
      setCfgForm({ source_type: "RTSP", stream_url: "" });
    }

    // incidents
    await refreshIncidents(mid);

    // live events
    try {
      lastIdRef.current = null;
      setEvents([]);
      const data = await getLiveEvents(mid, null);
      setIsActive(data.is_active);
      setEvents(data.events || []);
      if ((data.events || []).length) lastIdRef.current = data.events[data.events.length - 1].id;

      // baseline sync if backend returns stream_start_ms
      if (data?.stream_start_ms != null) {
        fallbackStartMsRef.current = Date.now() - Number(data.stream_start_ms);
      }
    } catch {
      setIsActive(false);
      setEvents([]);
    }
  }

  useEffect(() => {
    if (!matchId) return;

    // reset
    fallbackStartMsRef.current = null;
    setDisplayMs(0);
    setSelectedIncident(null);
    setReviewOpen(false);
    setReviewDraft(null);

    loadAll(Number(matchId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  async function pollLive(mid) {
    const data = await getLiveEvents(mid, lastIdRef.current);
    setIsActive(data.is_active);

    const incoming = data.events || [];
    if (incoming.length) {
      lastIdRef.current = incoming[incoming.length - 1].id;
      setEvents((p) => [...p, ...incoming]);
    }
  }

  useEffect(() => {
    if (!matchId || !isActive) {
      if (pollLiveRef.current) clearInterval(pollLiveRef.current);
      pollLiveRef.current = null;
      return;
    }

    if (!pollLiveRef.current) {
      pollLiveRef.current = setInterval(
        () => pollLive(Number(matchId)).catch(() => {}),
        2000
      );
    }

    return () => {
      if (pollLiveRef.current) clearInterval(pollLiveRef.current);
      pollLiveRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, matchId]);

  /* ------------------------ Stream actions ------------------------ */

  async function onSaveConfig() {
    if (!matchId) return;
    if (!canConfigure) return setErr("Permission denied");

    setErr("");
    setMsg("Saving config...");
    try {
      const data = await saveStreamConfig(Number(matchId), cfgForm);
      setCfg(data);
      setMsg("Camera config saved");
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to save config");
      setMsg("");
    }
  }

  async function onConnect() {
    if (!matchId) return;
    setErr("");
    setMsg("");

    try {
      const data = await connectStream(Number(matchId));
      setMsg(data.detail || "Connecting...");
      const s = await getStreamStatus(Number(matchId));
      setCfgStatus(s);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Connect failed");
    }
  }

  /* ------------------------ Live start/stop ------------------------ */

  async function onStartLive() {
    if (!matchId) return setErr("Select match first");
    if (!isPremium) return setErr("Premium subscription required");
    if (!canLiveControl) return setErr("Permission denied");

    setErr("");
    setMsg("Starting live...");
    try {
      await liveStart(Number(matchId));
      setMsg("Live started");
      setIsActive(true);

      // demo baseline
      fallbackStartMsRef.current = Date.now();

      // reload
      lastIdRef.current = null;
      setEvents([]);
      const data = await getLiveEvents(Number(matchId), null);
      setIsActive(data.is_active);
      setEvents(data.events || []);
      lastIdRef.current =
        (data.events || []).length ? data.events[data.events.length - 1].id : null;

      if (data?.stream_start_ms != null) {
        fallbackStartMsRef.current = Date.now() - Number(data.stream_start_ms);
      }

      await refreshIncidents(Number(matchId));
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to start live");
      setMsg("");
    }
  }

  async function onStopLive() {
    if (!matchId) return;
    if (!canLiveControl) return setErr("Permission denied");

    setErr("");
    setMsg("Stopping live...");
    try {
      await liveStop(Number(matchId));
      setMsg("Live stopped");
      setIsActive(false);

      fallbackStartMsRef.current = null;
      setDisplayMs(0);
      setReviewOpen(false);
      setReviewDraft(null);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to stop live");
      setMsg("");
    }
  }

  /* ------------------------ Quick events ------------------------ */

  async function quickEvent(type) {
    if (!matchId) return setErr("Select match first");
    if (!isActive) return setErr("Live not active");

    setErr("");
    setMsg("");

    const stream_time_ms = getStreamTimeMs();

    try {
      const created = await addLiveEvent(Number(matchId), {
        event_type: type,
        stream_time_ms,
        payload: {},
      });

      setEvents((p) => [...p, created]);
      lastIdRef.current = created.id;

      // FOUL/CARD create incidents for review queue
      if (type === "FOUL" || type === "CARD") {
        const inc = await createManualIncident(Number(matchId), {
          incident_type: type,
          event_time_ms: stream_time_ms,
          clip_start_ms: Math.max(0, stream_time_ms - 10_000),
          clip_end_ms: stream_time_ms + 2_000,
          payload: { from_quick_event: true, mode: "LIVE" },
        });
        setIncidents((p) => [inc, ...p]);
      }

      setMsg(`${type} added`);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to add event");
    }
  }

  /* ------------------------ Decisions / Overrides ------------------------ */

  async function onDecision(incidentId, statusVal) {
    if (!canOverride) return setErr("Permission denied");

    setErr("");
    setMsg("");
    try {
      const updated = await overrideIncident(incidentId, {
        status: statusVal,
        override_reason: `Set to ${statusVal} from Review Modal`,
      });

      setIncidents((p) => p.map((x) => (x.id === updated.id ? updated : x)));
      if (selectedIncident?.id === updated.id) setSelectedIncident(updated);
      setMsg(`Incident #${incidentId} updated`);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Update failed");
    }
  }

  /* ------------------------ Auto trigger placeholder ------------------------ */
  // Auto trigger will be implemented in the AI sprint
  // For now, this is disabled

  /* ------------------------ Review modal flows ------------------------ */

  function openManualTriggerModal() {
    if (!matchId) return setErr("Select match first");
    if (!isActive) return setErr("Live not active");
    if (!isPremium) return setErr("Premium subscription required");

    if (!hlsDvrUrl) {
      return setErr("HLS DVR replay not available yet. Connect stream + DVR first.");
    }

    setErr("");
    setMsg("");

    const nowMs = getStreamTimeMs();
    setReviewDraft({
      baseMs: nowMs,
      startMs: Math.max(0, nowMs - 10_000),
      endMs: nowMs + 2_000,
    });

    setReviewMode("CREATE");
    setSelectedIncident(null);
    setReviewOpen(true);
  }

  function openIncidentReviewModal(inc) {
    setSelectedIncident(inc);
    setReviewMode("REVIEW");
    setReviewDraft(null);
    setReviewOpen(true);
  }

  const modalVideoRefData = useMemo(() => {
    if (reviewMode === "CREATE") {
      return hlsDvrUrl ? { type: "HLS_DVR", hls_url: hlsDvrUrl } : null;
    }

    const vr = selectedIncident?.video_ref;
    if (vr?.ref_type === "HLS_DVR" && vr.hls_url) return { type: "HLS_DVR", hls_url: vr.hls_url };
    if (vr?.ref_type === "UPLOAD" && vr.media_url) return { type: "UPLOAD", media_url: vr.media_url };

    // fallback for live
    if (hlsDvrUrl) return { type: "HLS_DVR", hls_url: hlsDvrUrl };
    return null;
  }, [reviewMode, selectedIncident, hlsDvrUrl]);

  const modalInitialClip = useMemo(() => {
    if (reviewMode === "CREATE" && reviewDraft) {
      return { startMs: reviewDraft.startMs, endMs: reviewDraft.endMs, baseMs: reviewDraft.baseMs };
    }
    if (selectedIncident) {
      return {
        startMs: selectedIncident.clip_start_ms,
        endMs: selectedIncident.clip_end_ms,
        baseMs: selectedIncident.event_time_ms,
      };
    }
    return null;
  }, [reviewMode, reviewDraft, selectedIncident]);

  async function onSaveClip({ clip_start_ms, clip_end_ms, event_time_ms }) {
    if (!matchId) return;

    // CREATE: create an incident from visual selection
    if (reviewMode === "CREATE") {
      const inc = await createManualIncident(Number(matchId), {
        incident_type: "MANUAL_REVIEW",
        event_time_ms,
        clip_start_ms,
        clip_end_ms,
        payload: { selected_via: "VISUAL_REPLAY", mode: "LIVE" },
      });

      setIncidents((p) => [inc, ...p]);
      setSelectedIncident(inc);
      setMsg("Manual review incident created");
      setReviewOpen(false);
      setReviewMode("REVIEW");
      return;
    }

    // REVIEW: persist updated clip window
    if (reviewMode === "REVIEW" && selectedIncident?.id) {
      const updated = await updateIncidentClip(selectedIncident.id, {
        clip_start_ms,
        clip_end_ms,
        event_time_ms,
      });

      setSelectedIncident(updated);
      await refreshIncidents(Number(matchId));
      setMsg("Clip window updated");
    }
  }

  async function onModalDecision(status) {
    if (!selectedIncident?.id) return;
    await onDecision(selectedIncident.id, status);
    await refreshIncidents(Number(matchId));
    setReviewOpen(false);
  }

  /* ------------------------ Render ------------------------ */

  const displaySec = Math.floor(displayMs / 1000);
  const matchDetailsText = selectedMatch
    ? `Venue: ${selectedMatch.venue} • Date: ${new Date(selectedMatch.match_date).toLocaleString()}`
    : "Select a match to begin.";

  return (
    <div className="space-y-5">
      {/* Top bar */}
      <div className="rounded-xl border bg-white p-4 md:p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="text-lg md:text-xl font-semibold">Live Referee Panel</div>
            <div className="text-xs text-gray-600 mt-1">
              Auto triggers are suggestions (play continues). Referee reviews replay and decides.
            </div>
          </div>

          <div className="flex items-center gap-3">
            {selectedMatch && (
              <button
                onClick={() => navigate(`/app/matches/${matchId}`)}
                className="h-10 rounded-md border bg-white px-4 text-sm hover:bg-gray-50"
              >
                ← Match Overview
              </button>
            )}

            <div className="h-10 rounded-md border bg-white px-3 text-sm flex items-center gap-3">
              <span className="font-medium">
                {displaySec}s <span className="text-gray-500">({secToMMSS(displaySec)})</span>
              </span>
              <span className="text-xs text-gray-500">{isActive ? "LIVE" : "—"}</span>
            </div>

            <div className="hidden md:flex text-xs rounded-full px-3 py-1 border bg-white">
              Plan: <span className="font-medium ml-1">{user?.organisation?.subscription_plan || "—"}</span>
            </div>
          </div>
        </div>

        {(err || msg) && (
          <div
            className={[
              "mt-4 rounded-lg border p-3 text-sm",
              err ? "border-red-300 bg-red-50" : "border-green-300 bg-green-50",
            ].join(" ")}
          >
            {err || msg}
          </div>
        )}
      </div>

      {/* Match control */}
      <section className="rounded-xl border bg-white p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="text-base font-medium">Match Control</div>
          <div className="text-xs text-gray-500">
            Role: <span className="font-medium">{role || "—"}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8">
            <div className="text-sm mb-2">Match</div>
            <select
              className="h-10 w-full rounded-md border px-3 bg-white text-sm"
              value={matchId}
              onChange={(e) => setMatchId(e.target.value)}
            >
              <option value="">Select match</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.id} — {teamsMap[m.home_team] || m.home_team} vs {teamsMap[m.away_team] || m.away_team}
                </option>
              ))}
            </select>

            <div className="mt-2 min-h-[18px] text-xs text-gray-600">{matchDetailsText}</div>
          </div>

          <div className="lg:col-span-4">
            <div className="text-sm mb-2">Actions</div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={openManualTriggerModal}
                className="h-10 rounded-md bg-[#0A4C8A] text-white text-sm disabled:opacity-50"
                disabled={!isActive}
                title={!isActive ? "Start live first" : ""}
              >
                Manual Trigger (Replay)
              </button>

              <button
                className="h-10 rounded-md border bg-gray-100 text-gray-400 text-sm cursor-not-allowed"
                disabled
                title="Coming in AI Sprint"
              >
                Auto Trigger (AI)
              </button>

              <button
                onClick={() => setSelectedIncident(null)}
                className="h-10 rounded-md border bg-white text-sm"
              >
                Clear Review
              </button>

              <button
                onClick={() => {
                  if (!matchId) return;
                  setErr("");
                  setMsg("");
                  loadAll(Number(matchId)).catch(() => setErr("Reload failed"));
                }}
                className="h-10 rounded-md border bg-white text-sm disabled:opacity-50"
                disabled={!matchId}
                title={!matchId ? "Select match first" : "Reload data"}
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main layout */}
      <div className="grid grid-cols-12 gap-5">
        {/* Stream */}
        <section className="col-span-12 xl:col-span-6 rounded-xl border bg-white p-5 space-y-4">
          <CardHeader title="Live Video Stream" rightBadge={cfgStatus?.status || "NOT_CONFIGURED"} />

          <div className="rounded-xl border overflow-hidden bg-black relative">
            <video ref={videoRef} className="w-full aspect-video bg-black" controls />
            <div className="absolute left-3 bottom-3 text-[11px] bg-black/60 text-white px-2 py-1 rounded">
              WebRTC live + HLS DVR replay will replace this player later. (Workflow ready)
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4">
              <div className="text-xs mb-1">Source</div>
              <select
                className="h-10 w-full rounded-md border px-3 bg-white text-sm"
                value={cfgForm.source_type}
                onChange={(e) => setCfgForm((p) => ({ ...p, source_type: e.target.value }))}
                disabled={!canConfigure}
              >
                <option value="RTSP">RTSP</option>
                <option value="WEBCAM">WEBCAM</option>
                <option value="URL">URL</option>
              </select>
            </div>

            <div className="md:col-span-8">
              <div className="text-xs mb-1">Stream URL</div>
              <input
                className="h-10 w-full rounded-md border px-3 text-sm"
                placeholder="rtsp://..."
                value={cfgForm.stream_url}
                onChange={(e) => setCfgForm((p) => ({ ...p, stream_url: e.target.value }))}
                disabled={!canConfigure}
              />
            </div>

            <div className="md:col-span-4">
              <button
                onClick={onSaveConfig}
                className="h-10 w-full rounded-md bg-[#0A4C8A] text-white text-sm disabled:opacity-50"
                disabled={!canConfigure}
                title={!canConfigure ? "Only ORG_ADMIN / MANAGER" : ""}
              >
                Save Config
              </button>
            </div>

            <div className="md:col-span-4">
              <button
                onClick={onConnect}
                className="h-10 w-full rounded-md border bg-white text-sm disabled:opacity-50"
                title={!isPremium ? "Premium required" : ""}
                disabled={!isPremium}
              >
                Connect Stream
              </button>
            </div>

            <div className="md:col-span-4">
              <button
                onClick={onStartLive}
                className="h-10 w-full rounded-md bg-[#FF6A2B] text-white text-sm disabled:opacity-50"
                disabled={!isPremium || !canLiveControl}
              >
                Start Live
              </button>
            </div>
          </div>

          <button
            onClick={onStopLive}
            className="h-10 w-full rounded-md bg-gray-900 text-white text-sm disabled:opacity-50"
            disabled={!isActive || !canLiveControl}
          >
            Stop Live
          </button>

          <div className="text-xs text-gray-600">
            AI (future):{" "}
            <span className="rounded bg-gray-100 px-2 py-1">Auto Detect</span>{" "}
            <span className="rounded bg-gray-100 px-2 py-1">Auto Track</span>{" "}
            <span className="rounded bg-gray-100 px-2 py-1">Foul Detector</span>{" "}
            <span className="text-gray-500 ml-1">(enabled later)</span>
          </div>
        </section>

        {/* Review Mode */}
        <section className="col-span-12 xl:col-span-3 rounded-xl border bg-white p-5">
          <CardHeader title="Review Mode" rightBadge={selectedIncident ? `#${selectedIncident.id}` : "NONE"} />

          {!selectedIncident ? (
            <div className="mt-4 text-sm text-gray-600">
              Select an incident from the queue to review and decide.
            </div>
          ) : (
            <ReviewPanel
              incident={selectedIncident}
              canOverride={canOverride}
              onReview={() => openIncidentReviewModal(selectedIncident)}
              onConfirm={() => onDecision(selectedIncident.id, "CONFIRMED")}
              onOverturn={() => onDecision(selectedIncident.id, "OVERTURNED")}
              onDismiss={() => onDecision(selectedIncident.id, "DISMISSED")}
            />
          )}

          <div className="mt-5 text-[11px] text-gray-500">
            Dismiss = ignore suggestion and continue match.
          </div>
        </section>

        {/* Queue + Quick events */}
        <section className="col-span-12 xl:col-span-3 space-y-5">
          <div className="rounded-xl border bg-white overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between bg-gray-50">
              <div className="text-sm font-medium">Incidents Queue</div>
              <span className="text-xs text-gray-500">Top 12</span>
            </div>

            <div className="max-h-[460px] overflow-auto">
              {incidents.length === 0 ? (
                <div className="px-4 py-6 text-sm text-gray-600">No incidents yet.</div>
              ) : (
                incidents.slice(0, 12).map((i) => (
                  <IncidentRow
                    key={i.id}
                    incident={i}
                    isSelected={selectedIncident?.id === i.id}
                    onSelect={() => setSelectedIncident(i)}
                    onReview={() => openIncidentReviewModal(i)}
                    onDismiss={() => onDecision(i.id, "DISMISSED")}
                    canOverride={canOverride}
                  />
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border bg-white p-5 space-y-3">
            <CardHeader title="Quick Events" rightBadge={isActive ? "ACTIVE" : "INACTIVE"} />

            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => quickEvent("GOAL")} className="h-11 rounded-md bg-[#FF6A2B] text-white text-sm">
                GOAL
              </button>
              <button onClick={() => quickEvent("FOUL")} className="h-11 rounded-md bg-[#0A4C8A] text-white text-sm">
                FOUL
              </button>
              <button onClick={() => quickEvent("CARD")} className="h-11 rounded-md bg-gray-900 text-white text-sm">
                CARD
              </button>
              <button onClick={() => quickEvent("NOTE")} className="h-11 rounded-md border bg-white text-sm">
                NOTE
              </button>
            </div>

            <div className="text-xs text-gray-600">
              FOUL/CARD will automatically create an incident for review.
            </div>
          </div>
        </section>
      </div>

      {/* Event feed */}
      <section className="rounded-xl border bg-white overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between bg-gray-50">
          <div className="text-sm font-medium">Live Event Feed</div>
          <div className="text-xs text-gray-500">Poll: 2s</div>
        </div>

        <div className="grid grid-cols-4 bg-gray-50 px-4 py-2 text-xs font-medium border-t">
          <div>ID</div>
          <div>Type</div>
          <div>Time (s)</div>
          <div>Created</div>
        </div>

        {events.map((ev) => (
          <div key={ev.id} className="grid grid-cols-4 px-4 py-3 text-sm border-t">
            <div>{ev.id}</div>
            <div className="font-medium">{ev.event_type}</div>
            <div className="text-gray-600">{ev.event_time_seconds}</div>
            <div className="text-gray-600">{new Date(ev.created_at).toLocaleString()}</div>
          </div>
        ))}

        {events.length === 0 && (
          <div className="px-4 py-6 text-sm text-gray-600">No live events yet.</div>
        )}
      </section>

      {/* Review Modal (visual replay) */}
      <ReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={
          reviewMode === "CREATE"
            ? "Manual Trigger (Visual Replay Selection)"
            : selectedIncident
            ? `Review Incident #${selectedIncident.id}`
            : "Review"
        }
        videoRefData={modalVideoRefData}
        initialClip={modalInitialClip}
        onSaveClip={onSaveClip}
        onDecision={reviewMode === "REVIEW" ? onModalDecision : undefined}
        decisionDisabled={!canOverride || reviewMode !== "REVIEW"}
        runDetectorDisabled={true}
      />
    </div>
  );
}

/* ---------- Small UI components ---------- */

function CardHeader({ title, rightBadge }) {
  return (
    <div className="flex items-center justify-between">
      <div className="text-base font-medium">{title}</div>
      <span className="text-xs rounded-full bg-gray-100 px-3 py-1">{rightBadge}</span>
    </div>
  );
}

function IncidentRow({ incident, isSelected, onSelect, onReview, onDismiss, canOverride }) {
  const tag = incident.source === "AUTO" ? "AUTO" : "MANUAL";
  const isOpen = incident.status === "OPEN";

  return (
    <div className={["px-4 py-3 border-t text-sm", isSelected ? "bg-orange-50" : "bg-white"].join(" ")}>
      <div className="flex items-center justify-between">
        <div className="font-medium">{incident.incident_type}</div>
        <span className="text-xs rounded-full bg-gray-100 px-2 py-1">{incident.status}</span>
      </div>

      <div className="text-xs text-gray-600 mt-1">
        t={incident.event_time_seconds}s{" "}
        <span className="ml-2 rounded bg-gray-100 px-2 py-0.5">{tag}</span>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <button onClick={onReview} className="h-9 rounded-md bg-[#0A4C8A] px-3 text-xs text-white">
          Review
        </button>

        <button onClick={onSelect} className="h-9 rounded-md border bg-white px-3 text-xs">
          Select
        </button>

        <button
          onClick={onDismiss}
          className="h-9 rounded-md border bg-white px-3 text-xs disabled:opacity-50"
          disabled={!canOverride || !isOpen}
          title={!isOpen ? "Only OPEN incidents can be dismissed" : ""}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function ReviewPanel({ incident, canOverride, onReview, onConfirm, onOverturn, onDismiss }) {
  const baseSec = Math.floor((incident.event_time_ms || 0) / 1000);
  const startSec = Math.floor((incident.clip_start_ms || 0) / 1000);
  const endSec = Math.floor((incident.clip_end_ms || 0) / 1000);

  return (
    <div className="space-y-3 mt-4">
      <div className="text-sm">
        <span className="font-medium">Type:</span> {incident.incident_type}{" "}
        <span className="ml-2 text-xs rounded bg-gray-100 px-2 py-0.5">{incident.source}</span>{" "}
        <span className="ml-2 text-xs rounded bg-gray-100 px-2 py-0.5">{incident.status}</span>
      </div>

      <div className="text-sm">
        <span className="font-medium">Match Time:</span> {baseSec}s{" "}
        <span className="text-gray-500">({secToMMSS(baseSec)})</span>
      </div>

      <div className="text-sm">
        <span className="font-medium">Clip Window:</span> {secToMMSS(startSec)} → {secToMMSS(endSec)}
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button className="h-10 rounded-md border bg-white text-sm" onClick={onReview}>
          Review Replay
        </button>

        <button
          className="h-10 rounded-md bg-gray-200 text-sm text-gray-500 cursor-not-allowed"
          disabled
          title="AI not integrated yet"
        >
          Run Foul Detector
        </button>

        <button
          className="h-10 rounded-md bg-[#0A4C8A] text-white text-sm disabled:opacity-50"
          disabled={!canOverride}
          onClick={onConfirm}
        >
          Confirm
        </button>

        <button
          className="h-10 rounded-md bg-gray-900 text-white text-sm disabled:opacity-50"
          disabled={!canOverride}
          onClick={onOverturn}
        >
          Overturn
        </button>
      </div>

      <button
        className="h-10 w-full rounded-md border bg-white text-sm disabled:opacity-50"
        disabled={!canOverride || incident.status !== "OPEN"}
        onClick={onDismiss}
        title={incident.status !== "OPEN" ? "Only OPEN incidents can be dismissed" : ""}
      >
        Dismiss (Continue Match)
      </button>

      <div className="text-xs text-gray-600">
        Auto triggers never stop the match automatically. Referee decides.
      </div>
    </div>
  );
}

/* ---------- Helpers ---------- */

function secToMMSS(s) {
  const sec = Math.max(0, Number(s) || 0);
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
