/**
 * LiveCaptureView — shown while a live session is running.
 *
 * Layout (top-to-bottom):
 *   1. Scoreboard strip  — team initials, score, match stats, LIVE badge
 *   2. Actions bar       — quick event buttons + match phase control
 *   3. Session info bar  — source type, buffer, timer, trigger / trim / end
 *   4. Content area      — video preview (left) + foul incidents sidebar (right)
 */
import { useRef, useEffect, useState, useMemo, useCallback } from "react";
import {
  Radio, Square, Database, Monitor, Camera, Video, FileVideo, Wifi,
  AlertTriangle, Flag, Scissors, Eye, Clock, Pencil, Play, Users,
} from "lucide-react";
import TrimReviewModal from "./TrimReviewModal";
import IncidentList from "./IncidentList";
import IncidentReviewModal from "./IncidentReviewModal";
import EventActionModal from "./EventActionModal";
import MatchEventsList from "./MatchEventsList";
import { getEventConfig, formatOffset } from "../../utils/live/eventConfig";
import { SOURCE_TYPES, getSourceLabel, isServerSource } from "../../utils/live/sourceConfig";
import * as liveApi from "../../api/live";

/* ── Helpers ──────────────────────────────────────────────────────── */

const SOURCE_ICONS = {
  [SOURCE_TYPES.SCREEN]: Monitor,
  [SOURCE_TYPES.CAMERA]: Camera,
  [SOURCE_TYPES.VIRTUAL_CAMERA]: Video,
  [SOURCE_TYPES.FILE_LIVE]: FileVideo,
  [SOURCE_TYPES.RTSP]: Wifi,
};

function useSessionTimer(startedAt) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const start = new Date(startedAt).getTime();
    const tick = () => setElapsed(Math.floor((Date.now() - start) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;
  return { formatted: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`, elapsed };
}

/* ── Quick-action button definitions matching the screenshot ─────── */

const QUICK_ACTIONS = [
  { type: "goal",        label: "Goal",        icon: "⚽", color: "bg-emerald-600 hover:bg-emerald-700 text-white" },
  { type: "yellow_card", label: "Yellow Card",  icon: "⚠",  color: "bg-yellow-500 hover:bg-yellow-600 text-white" },
  { type: "red_card",    label: "Red Card",     icon: "🟥", color: "bg-red-600 hover:bg-red-700 text-white" },
  { type: "substitution",label: "Sub",          icon: "⇄",  color: "bg-teal-600 hover:bg-teal-700 text-white" },
  { type: "correction",  label: "Correct",      icon: null,  color: "bg-slate-700 hover:bg-slate-800 text-white dark:bg-slate-600 dark:hover:bg-slate-500" },
];

/* ── Signal health badge for viewer mode ──────────────────────────── */

function ViewerPreview({ sessionId, onDelayUpdate }) {
  const videoARef = useRef(null);
  const videoBRef = useRef(null);
  const activeRef = useRef("A"); // which video is currently visible
  const [loading, setLoading] = useState(true);
  const [delaySecs, setDelaySecs] = useState(null);
  const lastTsRef = useRef(null);
  const pendingRef = useRef(false); // prevent overlapping loads

  // Poll for new video segments every 2s
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;

    const poll = async () => {
      if (pendingRef.current) return; // skip if still loading previous segment
      try {
        const { data } = await liveApi.getPreviewSegment(sessionId);
        if (cancelled) return;
        if (data.segment_url && data.segment_ts !== lastTsRef.current) {
          lastTsRef.current = data.segment_ts;
          const url = data.segment_url + "?t=" + Date.now();

          // Calculate delay
          const serverTs = typeof data.segment_ts === "number"
            ? data.segment_ts * 1000
            : new Date(data.segment_ts).getTime();
          const delay = Math.round((Date.now() - serverTs) / 1000) + 5;
          const clampedDelay = Math.max(0, Math.min(delay, 120));
          setDelaySecs(clampedDelay);
          if (onDelayUpdate) onDelayUpdate(clampedDelay);

          // Double-buffer: load into the hidden video, swap on loadeddata
          const isA = activeRef.current === "A";
          const nextVideo = isA ? videoBRef.current : videoARef.current;
          const currVideo = isA ? videoARef.current : videoBRef.current;

          if (nextVideo && !cancelled) {
            pendingRef.current = true;

            // Clean up any previous handlers
            nextVideo.onloadeddata = null;
            nextVideo.onerror = null;

            nextVideo.onloadeddata = () => {
              if (cancelled) { pendingRef.current = false; return; }

              const doSwap = () => {
                nextVideo.style.zIndex = "2";
                nextVideo.style.visibility = "visible";
                if (currVideo) {
                  currVideo.style.zIndex = "1";
                  requestAnimationFrame(() => {
                    if (currVideo) currVideo.style.visibility = "hidden";
                  });
                }
                activeRef.current = isA ? "B" : "A";
                pendingRef.current = false;
                setLoading(false);
              };

              nextVideo.play().then(doSwap).catch(doSwap);
            };

            nextVideo.onerror = () => {
              pendingRef.current = false;
            };

            nextVideo.src = url;
          }
        }
      } catch {}
    };

    poll();
    const interval = setInterval(poll, 2000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [sessionId, onDelayUpdate]);

  const delayLabel = delaySecs != null
    ? delaySecs < 60 ? `~${delaySecs}s delay` : `~${Math.round(delaySecs / 60)}m delay`
    : "delayed";

  return (
    <div className="relative w-full h-full min-h-[380px] bg-black">
      {/* Always render video elements so refs are available for polling */}
      <video
        ref={videoARef}
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-contain"
        style={{ zIndex: 2, visibility: loading ? "hidden" : "visible" }}
      />
      <video
        ref={videoBRef}
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-contain"
        style={{ zIndex: 1, visibility: "hidden" }}
      />

      {/* Waiting overlay — shown until first segment loads */}
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3" style={{ zIndex: 5 }}>
          <Eye size={48} className="opacity-40 text-slate-400" />
          <p className="text-sm text-slate-400">Waiting for live video from operator…</p>
          <p className="text-xs text-slate-500">
            Video will appear once the operator's stream is active.
          </p>
        </div>
      )}

      {/* LIVE badge + delay indicator */}
      {!loading && (
        <div className="absolute top-3 left-3 flex items-center gap-2" style={{ zIndex: 3 }}>
          <span className="flex items-center gap-1.5 rounded-md bg-blue-600/90 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
            <Eye size={11} />
            LIVE
          </span>
          <span className="flex items-center gap-1 rounded-md bg-amber-500/90 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
            <Clock size={10} />
            {delayLabel}
          </span>
        </div>
      )}
    </div>
  );
}

function SignalBadge({ lastHeartbeat }) {
  const ageSeconds = (Date.now() - new Date(lastHeartbeat).getTime()) / 1000;
  if (ageSeconds < 10) {
    return (
      <span className="flex items-center gap-1 rounded-md bg-green-100 dark:bg-green-900/30 px-2 py-0.5 text-xs font-medium text-green-600 dark:text-green-400">
        <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
        Signal OK
      </span>
    );
  }
  if (ageSeconds < 30) {
    return (
      <span className="flex items-center gap-1 rounded-md bg-amber-100 dark:bg-amber-900/30 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Signal Delayed
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 rounded-md bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-xs font-medium text-red-500 dark:text-red-400">
      <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
      No Signal
    </span>
  );
}

/* ── Scoreboard Strip ────────────────────────────────────────────── */

function TeamInitial({ team, fallback }) {
  const name = team?.short_name || team?.name || fallback || "??";
  const initial = name.charAt(0).toUpperCase();
  const color = team?.color || team?.primary_color || (fallback === "HOME" ? "#3B82F6" : "#22C55E");
  return team?.logo_url ? (
    <img src={team.logo_url} alt={name} className="w-7 h-7 rounded-full object-cover shrink-0 bg-white" />
  ) : (
    <span
      className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
      style={{ backgroundColor: color }}
    >
      {initial}
    </span>
  );
}

function ScoreboardStrip({ session, events, elapsed, onPhaseEvent }) {
  const home = session?.home_team_detail;
  const away = session?.away_team_detail;
  const homeName = home?.short_name?.toUpperCase() || home?.name?.slice(0, 3)?.toUpperCase() || "HOME";
  const awayName = away?.short_name?.toUpperCase() || away?.name?.slice(0, 3)?.toUpperCase() || "AWAY";

  // Compute stats from events
  const stats = useMemo(() => {
    const s = { home_goals: 0, away_goals: 0, home_yc: 0, away_yc: 0, home_rc: 0, away_rc: 0, home_sub: 0, away_sub: 0 };
    (events || []).forEach((e) => {
      const side = e.team === home?.id ? "home" : e.team === away?.id ? "away" : null;
      if (!side) return;
      if (e.event_type === "goal") s[`${side}_goals`]++;
      if (e.event_type === "yellow_card") s[`${side}_yc`]++;
      if (e.event_type === "red_card") s[`${side}_rc`]++;
      if (e.event_type === "substitution") s[`${side}_sub`]++;
    });
    return s;
  }, [events, home?.id, away?.id]);

  // Determine match phase from events
  const matchPhase = useMemo(() => {
    const types = (events || []).map((e) => e.event_type);
    if (types.includes("full_time")) return "Full Time";
    const kickOffs = types.filter((t) => t === "kick_off").length;
    if (types.includes("half_time") && kickOffs >= 2) return "Second Half";
    if (types.includes("half_time")) return "Half Time";
    if (kickOffs >= 1) return "First Half";
    return "Pre-Match";
  }, [events]);

  // Next phase action
  const nextPhase = useMemo(() => {
    const types = (events || []).map((e) => e.event_type);
    if (types.includes("full_time")) return null;
    const kickOffs = types.filter((t) => t === "kick_off").length;
    if (types.includes("half_time") && kickOffs >= 2) return { type: "full_time", label: "Full Time ›" };
    if (types.includes("half_time")) return { type: "kick_off", label: "2nd Half ›" };
    if (kickOffs >= 1) return { type: "half_time", label: "Half Time ›" };
    return { type: "kick_off", label: "Kick Off ›" };
  }, [events]);

  return (
    <div className="flex items-center rounded-xl bg-slate-800 dark:bg-slate-900 px-5 py-3 text-white">
      {/* LIVE badge + phase + next phase button */}
      <div className="flex flex-col items-center gap-1 mr-6">
        <span className="flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-0.5 text-[11px] font-bold animate-pulse">
          <Radio size={10} />
          LIVE
        </span>
        <span className="text-[10px] text-slate-400 font-medium">{matchPhase}</span>
        {nextPhase && (
          <button
            onClick={() => onPhaseEvent?.(nextPhase.type)}
            className="mt-0.5 rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 py-0.5 text-[10px] font-bold text-white transition whitespace-nowrap"
          >
            {nextPhase.label}
          </button>
        )}
      </div>

      {/* Center — teams + score */}
      <div className="flex-1 flex items-center justify-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold tracking-wide">{homeName}</span>
          <TeamInitial team={home} fallback="HOME" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-black tabular-nums">{stats.home_goals}</span>
          <span className="text-lg text-slate-400 font-bold">:</span>
          <span className="text-3xl font-black tabular-nums">{stats.away_goals}</span>
        </div>
        <div className="flex items-center gap-2">
          <TeamInitial team={away} fallback="AWAY" />
          <span className="text-sm font-bold tracking-wide">{awayName}</span>
        </div>
      </div>

      {/* Right — match stats */}
      <div className="ml-6 flex flex-col gap-0.5 text-[11px] font-mono tabular-nums">
        <div className="flex items-center gap-1">
          <span>{stats.home_yc}</span>
          <span className="text-yellow-400 font-bold">YC</span>
          <span>{stats.away_yc}</span>
        </div>
        <div className="flex items-center gap-1">
          <span>{stats.home_rc}</span>
          <span className="text-red-400 font-bold">RC</span>
          <span>{stats.away_rc}</span>
        </div>
        <div className="flex items-center gap-1">
          <span>{stats.home_sub}</span>
          <span className="text-slate-400 font-bold">SUB</span>
          <span>{stats.away_sub}</span>
        </div>
      </div>
    </div>
  );
}

/* ── Main Component ──────────────────────────────────────────────── */

export default function LiveCaptureView({
  session,
  stream,
  sourceType,
  incidents,
  events = [],
  triggering,
  triggerError,
  onTrigger,
  onStop,
  onRefresh,
  onEventCreated,
  bufferedSeconds = 0,
  config,
  trimReview,
  sourceStatus,
  isViewer = false,
  videoRef: externalVideoRef,
}) {
  const localVideoRef = useRef(null);
  const videoRef = externalVideoRef || localVideoRef;
  const [showEventModal, setShowEventModal] = useState(false);
  const [quickEventType, setQuickEventType] = useState("");
  const [eventLoading, setEventLoading] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);
  const [reviewIncident, setReviewIncident] = useState(null);
  const [isPublic, setIsPublic] = useState(session?.is_public ?? false);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const { formatted: timer, elapsed } = useSessionTimer(session?.started_at);
  const [viewerDelay, setViewerDelay] = useState(0);

  // For viewers, show the "delayed" match time (what they're actually watching)
  const displayElapsed = isViewer ? Math.max(0, elapsed - viewerDelay) : elapsed;
  const displayMins = Math.floor(displayElapsed / 60);
  const displaySecs = displayElapsed % 60;
  const displayTimer = isViewer
    ? `${String(displayMins).padStart(2, "0")}:${String(displaySecs).padStart(2, "0")}`
    : timer;

  const minBuffer = config?.min_buffer_seconds ?? 8;
  const bufferReady = bufferedSeconds >= minBuffer;
  const isServer = isServerSource(sourceType);
  const SourceIcon = SOURCE_ICONS[sourceType] || Monitor;

  const homeTeam = session?.home_team_detail;
  const awayTeam = session?.away_team_detail;

  // Sync is_public from session prop
  useEffect(() => {
    if (session?.is_public !== undefined) setIsPublic(session.is_public);
  }, [session?.is_public]);

  const handleTogglePublic = useCallback(async () => {
    setTogglingPublic(true);
    try {
      const { data } = await liveApi.toggleSessionPublic(session.id);
      setIsPublic(data.is_public);
    } catch {}
    setTogglingPublic(false);
  }, [session?.id]);

  // Attach stream to preview video element (browser sources only)
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const handleQuickEvent = useCallback((type) => {
    if (type === "correction") {
      setQuickEventType("");
      setShowEventModal(true);
      return;
    }
    setQuickEventType(type);
    setShowEventModal(true);
  }, []);

  const handlePhaseEvent = useCallback(async (type) => {
    try {
      await liveApi.createEvent(session.id, { event_type: type, offset_seconds: elapsed });
      onEventCreated?.();
    } catch {}
  }, [session?.id, elapsed, onEventCreated]);

  const handleEventSubmit = useCallback(async (data) => {
    setEventLoading(true);
    try {
      if (data.offset_seconds == null) data.offset_seconds = elapsed;
      await liveApi.createEvent(session.id, data);
      setShowEventModal(false);
      onEventCreated?.();
    } catch {}
    setEventLoading(false);
  }, [session?.id, elapsed, onEventCreated]);

  const handleSelectIncident = useCallback((inc) => {
    setSelectedIncidentId(inc ? inc.id : null);
    if (inc) setReviewIncident(inc);
  }, []);

  const handleCloseReview = useCallback(() => {
    setReviewIncident(null);
  }, []);

  const handleReviewUpdate = useCallback(() => {
    onRefresh?.();
  }, [onRefresh]);

  const handleDeleteIncident = useCallback(() => {
    onRefresh?.();
  }, [onRefresh]);

  return (
    <div className="flex flex-col gap-3">
      {/* ── 1. Scoreboard Strip ────────────────────────────────── */}
      <ScoreboardStrip session={session} events={events} elapsed={elapsed} onPhaseEvent={isViewer ? undefined : handlePhaseEvent} />

      {/* ── Viewer mode banner ─────────────────────────────────── */}
      {isViewer && (
        <div className="flex items-center gap-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 px-4 py-2">
          <Eye size={14} className="text-blue-500" />
          <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
            Viewing — started by {session?.created_by_name || "another user"}. You are monitoring this session.
          </span>
        </div>
      )}

      {/* ── 2. Actions Bar (operator only) ─────────────────────── */}
      {!isViewer && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mr-1">
            Actions
          </span>
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.type}
              onClick={() => handleQuickEvent(action.type)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition shadow-sm ${action.color}`}
            >
              {action.icon ? <span>{action.icon}</span> : <Pencil size={12} />}
              {action.label}
            </button>
          ))}
        </div>
      )}

      {/* ── 3. Session Info Bar ────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-2 py-1">
        {/* Left — source info */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="flex items-center gap-1.5 rounded-md bg-slate-100 dark:bg-slate-700/80 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            <SourceIcon size={12} />
            SESSION
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            {getSourceLabel(sourceType)}
          </span>
          {/* Buffer badge (operator only, browser sources) */}
          {!isServer && !isViewer && (
            <span
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                bufferReady
                  ? "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400"
                  : "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
              }`}
            >
              Buffer: {Math.floor(bufferedSeconds)}s
              {bufferReady && " ✓"}
            </span>
          )}
          {/* Server source status */}
          {isServer && sourceStatus && (
            <span
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                sourceStatus === "active"
                  ? "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400"
                  : sourceStatus === "connecting" || sourceStatus === "reconnecting"
                  ? "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                  : "bg-red-100 dark:bg-red-900/30 text-red-500 dark:text-red-400"
              }`}
            >
              {sourceStatus}
            </span>
          )}
          {/* Timer */}
          <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <Clock size={12} />
            {displayTimer}
            {isViewer && viewerDelay > 0 && (
              <span className="text-[10px] text-amber-500 dark:text-amber-400 ml-1">
                (~{viewerDelay}s behind)
              </span>
            )}
          </span>
          {/* Signal health (viewer mode) */}
          {isViewer && session?.last_heartbeat_at && (
            <SignalBadge lastHeartbeat={session.last_heartbeat_at} />
          )}
        </div>

        {/* Right — action buttons (operator only) */}
        {!isViewer && (
          <div className="flex items-center gap-2">
            {/* Public toggle */}
            <button
              onClick={handleTogglePublic}
              disabled={togglingPublic}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition border ${
                isPublic
                  ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400"
              } hover:opacity-80 disabled:opacity-50`}
              title={isPublic ? "Session is viewable by your org — click to make private" : "Make session viewable by your org"}
            >
              <Users size={13} />
              {isPublic ? "Public" : "Private"}
            </button>
            {triggerError && (
              <span className="text-[11px] text-red-500 max-w-[200px] truncate">{triggerError}</span>
            )}
            <button
              onClick={onTrigger}
              disabled={triggering || (!isServer && !bufferReady)}
              className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition shadow-sm"
            >
              <Flag size={14} />
              Flag Incident
            </button>
            {trimReview && (
              <button
                onClick={() => trimReview.openModal()}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                <Scissors size={14} />
                Trim Review
              </button>
            )}
            <button
              onClick={onStop}
              className="flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-700 px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
            >
              <Square size={14} />
              End Session
            </button>
          </div>
        )}
      </div>

      {/* ── 4. Content Area — Video + Sidebar ─────────────────── */}
      <div className="flex flex-col lg:flex-row gap-4">
        {/* Video preview */}
        <div className="flex-1 min-w-0">
          <div className="relative rounded-xl overflow-hidden bg-black min-h-[380px]">
            {stream ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-contain"
                />
                {/* RECORDING badge */}
                <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-md bg-green-600/90 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  RECORDING
                </div>
              </>
            ) : isServer || isViewer ? (
              <div className="flex flex-col items-center justify-center h-full min-h-[380px] gap-3 text-slate-500">
                {isViewer ? (
                  <ViewerPreview sessionId={session?.id} onDelayUpdate={setViewerDelay} />
                ) : (
                  <>
                    <Wifi size={48} className="opacity-40" />
                    <p className="text-sm">
                      {sourceStatus === "active"
                        ? "RTSP stream recording on server…"
                        : sourceStatus === "connecting"
                        ? "Connecting to RTSP stream…"
                        : "Waiting for stream…"}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-500">
                      Server-side recording — preview not available in browser.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-center h-full min-h-[380px] text-slate-500 text-sm">
                Waiting for source…
              </div>
            )}
          </div>

          {/* Event timeline bar */}
          <div className="mt-2">
            <div className="relative h-5 rounded-full bg-slate-200 dark:bg-slate-700/60 overflow-visible">
              {/* Elapsed fill */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-slate-300 dark:bg-slate-600 transition-all duration-1000"
                style={{ width: "100%" }}
              />
              {/* Event markers */}
              {elapsed > 0 && events?.filter((e) => e.offset_seconds != null).map((e) => {
                const pct = Math.min(100, (e.offset_seconds / elapsed) * 100);
                const colors = {
                  goal: "bg-emerald-500", yellow_card: "bg-amber-400", red_card: "bg-red-500",
                  substitution: "bg-teal-400", kick_off: "bg-sky-500", half_time: "bg-slate-500",
                  full_time: "bg-slate-600", penalty: "bg-purple-500",
                };
                return (
                  <div
                    key={e.id}
                    className="group absolute top-1/2 -translate-y-1/2 z-10"
                    style={{ left: `${pct}%` }}
                  >
                    <span className={`block w-2.5 h-2.5 rounded-full ${colors[e.event_type] || "bg-slate-400"} border border-white dark:border-slate-800 shadow -ml-[5px]`} />
                    <span className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-800 dark:bg-slate-600 px-1.5 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100 transition pointer-events-none">
                      {getEventConfig(e.event_type).label} · {formatOffset(e.offset_seconds)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between mt-0.5 text-[10px] text-slate-400 font-mono tabular-nums">
              <span>0:00</span>
              <span>{formatOffset(elapsed)}</span>
            </div>
          </div>
        </div>

        {/* Foul Incidents Sidebar */}
        <div className="lg:w-80 shrink-0 flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 overflow-hidden max-h-[520px]">
          {/* Sidebar header */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700">
            <Eye size={14} className="text-slate-400" />
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Foul Incidents
            </span>
            <span className="ml-auto bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
              {incidents.length}
            </span>
          </div>

          {/* Sidebar body */}
          <div className="flex-1 overflow-y-auto px-1 py-1">
            {incidents.length > 0 ? (
              <IncidentList
                incidents={incidents}
                selectedId={selectedIncidentId}
                onSelect={handleSelectIncident}
              />
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-700/40 flex items-center justify-center mb-3">
                  <Flag size={22} className="text-slate-300 dark:text-slate-500" />
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">No incidents yet</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Flag a moment to start tracking</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 5. Match Events (bottom) ──────────────────────────── */}
      <MatchEventsList
        events={events}
        incidents={incidents}
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        collapsible
      />

      {/* ── Modals ────────────────────────────────────────────── */}
      <EventActionModal
        open={showEventModal}
        onClose={() => setShowEventModal(false)}
        onSubmit={handleEventSubmit}
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        defaultType={quickEventType}
        elapsedSeconds={elapsed}
        loading={eventLoading}
      />
      <IncidentReviewModal
        open={!!reviewIncident}
        incident={reviewIncident}
        onClose={handleCloseReview}
        onUpdate={handleReviewUpdate}
      />
      {trimReview && (
        <TrimReviewModal
          open={trimReview.open}
          onClose={trimReview.closeModal}
          contextLoading={trimReview.contextLoading}
          contextError={trimReview.contextError}
          contextVideoUrl={trimReview.contextVideoUrl}
          selection={trimReview.selection}
          analysis={trimReview.analysis}
          onRunAnalysis={trimReview.runAnalysis}
          onSaveAsIncident={trimReview.saveAsIncident}
          onDurationReady={trimReview.handleDurationReady}
          onIncidentUpdate={handleReviewUpdate}
        />
      )}
    </div>
  );
}
