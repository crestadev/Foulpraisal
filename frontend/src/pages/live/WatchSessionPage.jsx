/**
 * WatchSessionPage — spectator view for a single public live session.
 * Shows live video preview, match events timeline, and incidents feed.
 */
import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  AlertTriangle,
  Loader2,
  Signal,
  MonitorPlay,
  Flag,
  Shield,
  Target,
  CircleDot,
  CornerDownRight,
  ArrowUpDown,
  Square,
  Zap,
  Eye,
  Timer,
  RefreshCw,
} from "lucide-react";
import {
  getWatchSession,
  getWatchSessionEvents,
  getWatchSessionIncidents,
  getWatchPreviewSegment,
} from "../../api/live";
import Header from "../../components/layout/Header";
import { PageContainer } from "../../components/ui";

const EVENT_ICONS = {
  GOAL: Target,
  YELLOW_CARD: Square,
  RED_CARD: Square,
  SUBSTITUTION: ArrowUpDown,
  KICK_OFF: CircleDot,
  HALF_TIME: Timer,
  FULL_TIME: Timer,
  PENALTY: Target,
  CORNER: CornerDownRight,
  FREE_KICK: Flag,
  OFFSIDE: Flag,
  INJURY: AlertTriangle,
  VAR_CHECK: Eye,
  FOUL: Shield,
  RESUME_PLAY: Zap,
};

const EVENT_COLORS = {
  GOAL: "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30",
  YELLOW_CARD: "text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/30",
  RED_CARD: "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30",
  HALF_TIME: "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30",
  FULL_TIME: "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30",
  PENALTY: "text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/30",
  FOUL: "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30",
};

const DEFAULT_EVENT_COLOR = "text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-700/50";

export default function WatchSessionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [events, setEvents] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [segmentUrl, setSegmentUrl] = useState(null);
  const [segmentTs, setSegmentTs] = useState(null);
  const videoRef = useRef(null);
  const lastSegmentTs = useRef(null);
  const [activeTab, setActiveTab] = useState("events"); // "events" | "incidents"

  const loadSession = useCallback(() => {
    return getWatchSession(id)
      .then(({ data }) => setSession(data))
      .catch((err) => {
        if (err.response?.status === 404) setError("Session not found or no longer public.");
        else setError("Failed to load session.");
      });
  }, [id]);

  const loadEvents = useCallback(() => {
    getWatchSessionEvents(id)
      .then(({ data }) => setEvents(data))
      .catch(() => {});
  }, [id]);

  const loadIncidents = useCallback(() => {
    getWatchSessionIncidents(id)
      .then(({ data }) => setIncidents(data))
      .catch(() => {});
  }, [id]);

  const loadSegment = useCallback(() => {
    getWatchPreviewSegment(id)
      .then(({ data }) => {
        if (data.segment_url && data.segment_ts !== lastSegmentTs.current) {
          setSegmentUrl(data.segment_url + "?t=" + data.segment_ts);
          setSegmentTs(data.segment_ts);
          lastSegmentTs.current = data.segment_ts;
        }
      })
      .catch(() => {});
  }, [id]);

  // Initial load
  useEffect(() => {
    Promise.all([loadSession(), loadEvents(), loadIncidents(), loadSegment()])
      .finally(() => setLoading(false));
  }, [loadSession, loadEvents, loadIncidents, loadSegment]);

  // Poll loop — refresh session, events, incidents, segment every 4s
  useEffect(() => {
    if (error) return;
    const iv = setInterval(() => {
      loadSession();
      loadEvents();
      loadIncidents();
      loadSegment();
    }, 4000);
    return () => clearInterval(iv);
  }, [error, loadSession, loadEvents, loadIncidents, loadSegment]);

  // Auto-play segment when URL changes
  useEffect(() => {
    if (segmentUrl && videoRef.current) {
      videoRef.current.src = segmentUrl;
      videoRef.current.play().catch(() => {});
    }
  }, [segmentUrl]);

  // If session ended, redirect to browse
  useEffect(() => {
    if (session && !["running", "stream_ready"].includes(session.status)) {
      // Session has ended
    }
  }, [session]);

  if (loading) {
    return (
      <>
        <Header title="Watch Live" />
        <PageContainer>
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        </PageContainer>
      </>
    );
  }

  if (error || !session) {
    return (
      <>
        <Header title="Watch Live" />
        <PageContainer>
          <div className="flex flex-col items-center gap-4 py-20">
            <AlertTriangle size={36} className="text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">{error || "Session not found."}</p>
            <Link to="/app/watch-live" className="btn-secondary text-xs">
              <ArrowLeft size={14} /> Back to Watch
            </Link>
          </div>
        </PageContainer>
      </>
    );
  }

  const home = session.home_team_detail;
  const away = session.away_team_detail;
  const isActive = ["running", "stream_ready"].includes(session.status);
  const elapsed = session.started_at
    ? Math.floor((Date.now() - new Date(session.started_at).getTime()) / 60000)
    : null;

  return (
    <>
      <Header title="Watch Live" />
      <PageContainer className="space-y-5">

        {/* Back link */}
        <Link
          to="/app/watch-live"
          className="flex items-center gap-1 text-xs text-slate-500 hover:text-blue-600 transition dark:text-slate-400 dark:hover:text-blue-400"
        >
          <ArrowLeft size={14} /> Back to Watch List
        </Link>

        {/* Main layout: Video + sidebar */}
        <div className="grid gap-5 lg:grid-cols-[1fr_320px] xl:grid-cols-[1fr_360px]">

          {/* ── Left: Video + match info ── */}
          <div className="space-y-4">
            {/* Video player */}
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm dark:border-slate-700">
              <div className="relative aspect-video flex items-center justify-center">
                {segmentUrl ? (
                  <video
                    ref={videoRef}
                    className="h-full w-full object-contain"
                    autoPlay
                    muted
                    playsInline
                    loop
                  />
                ) : session.preview_frame_url ? (
                  <img
                    src={session.preview_frame_url}
                    alt="Live preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-3 text-slate-500">
                    <MonitorPlay size={48} className="text-slate-600" />
                    <p className="text-sm">Waiting for stream…</p>
                  </div>
                )}

                {/* Overlay badges */}
                <div className="absolute top-3 left-3 flex items-center gap-2">
                  {isActive ? (
                    <span className="flex items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white shadow-lg">
                      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                      LIVE
                    </span>
                  ) : (
                    <span className="rounded-lg bg-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300">
                      Ended
                    </span>
                  )}
                  {session.status === "stream_ready" && (
                    <span className="flex items-center gap-1 rounded-lg bg-emerald-600/90 px-2.5 py-1 text-xs text-white">
                      <Signal size={11} /> Stream Active
                    </span>
                  )}
                </div>
                {elapsed != null && (
                  <span className="absolute top-3 right-3 flex items-center gap-1 rounded-lg bg-black/60 px-2.5 py-1 text-xs text-white">
                    <Clock size={11} /> {elapsed} min
                  </span>
                )}
              </div>
            </div>

            {/* Match info bar */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <div className="flex items-center gap-4">
                {/* Session name + operator */}
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 truncate">
                    {session.name || `Live Session #${session.id}`}
                  </h2>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                    Operated by {session.created_by_name || "Unknown"}
                  </p>
                </div>

                {/* Teams */}
                {(home || away) && (
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-700/50 px-4 py-2">
                    <TeamBadge team={home} fallback="Home" />
                    <span className="text-xs font-medium text-slate-400">vs</span>
                    <TeamBadge team={away} fallback="Away" />
                  </div>
                )}

                {/* Stats */}
                <div className="flex items-center gap-4 text-center">
                  <div>
                    <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{events.length}</p>
                    <p className="text-[10px] text-slate-400">Events</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-amber-600 dark:text-amber-400">{incidents.length}</p>
                    <p className="text-[10px] text-slate-400">Incidents</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ── Right: Events & Incidents sidebar ── */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800 flex flex-col max-h-[calc(100vh-180px)] lg:sticky lg:top-4">
            {/* Tab switcher */}
            <div className="flex border-b border-slate-100 dark:border-slate-700">
              <button
                onClick={() => setActiveTab("events")}
                className={`flex-1 px-4 py-3 text-xs font-semibold transition ${
                  activeTab === "events"
                    ? "text-blue-600 border-b-2 border-blue-600 dark:text-blue-400 dark:border-blue-400"
                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                }`}
              >
                Match Events ({events.length})
              </button>
              <button
                onClick={() => setActiveTab("incidents")}
                className={`flex-1 px-4 py-3 text-xs font-semibold transition ${
                  activeTab === "incidents"
                    ? "text-amber-600 border-b-2 border-amber-600 dark:text-amber-400 dark:border-amber-400"
                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                }`}
              >
                Incidents ({incidents.length})
              </button>
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {activeTab === "events" ? (
                events.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                    No events recorded yet
                  </p>
                ) : (
                  events.map((evt) => <EventRow key={evt.id} event={evt} />)
                )
              ) : (
                incidents.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                    No incidents flagged yet
                  </p>
                ) : (
                  incidents.map((inc) => <IncidentRow key={inc.id} incident={inc} />)
                )
              )}
            </div>

            {/* Auto-refresh indicator */}
            <div className="border-t border-slate-100 dark:border-slate-700 px-3 py-2 flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
              <RefreshCw size={10} className="animate-spin" style={{ animationDuration: "4s" }} />
              Auto-refreshing every 4s
            </div>
          </div>
        </div>
      </PageContainer>
    </>
  );
}

/* ── Sub-components ──────────────────────────────────────────────────── */

function TeamBadge({ team, fallback }) {
  if (!team) {
    return <span className="text-xs text-slate-400">{fallback}</span>;
  }
  return (
    <div className="flex items-center gap-2">
      {team.logo_url ? (
        <img src={team.logo_url} alt={team.name} className="h-7 w-7 rounded-lg object-cover" />
      ) : (
        <div
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-bold text-white"
          style={{ backgroundColor: team.color || "#3b82f6" }}
        >
          {(team.short_name || team.name || "?").slice(0, 2).toUpperCase()}
        </div>
      )}
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[80px]">
        {team.name}
      </span>
    </div>
  );
}

function EventRow({ event }) {
  const Icon = EVENT_ICONS[event.event_type] || Flag;
  const colorClass = EVENT_COLORS[event.event_type] || DEFAULT_EVENT_COLOR;

  const mins = event.offset_seconds != null
    ? `${Math.floor(event.offset_seconds / 60)}'`
    : "";

  return (
    <div className="flex items-start gap-2.5 rounded-xl px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition">
      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${colorClass}`}>
        <Icon size={14} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {event.event_type_display || event.event_type.replace(/_/g, " ")}
          </span>
          {mins && (
            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">{mins}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
          {event.team_detail?.name && <span>{event.team_detail.name}</span>}
          {event.primary_player_name && (
            <>
              {event.team_detail?.name && <span>·</span>}
              <span>{event.primary_player_name}</span>
            </>
          )}
          {event.note && <span className="truncate max-w-[120px]">· {event.note}</span>}
        </div>
      </div>
    </div>
  );
}

function IncidentRow({ incident }) {
  const decision = incident.final_decision || "pending";
  const decisionConfig = {
    pending: { label: "Pending", color: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" },
    foul: { label: "Foul", color: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" },
    no_foul: { label: "No Foul", color: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" },
    dismissed: { label: "Dismissed", color: "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400" },
  };
  const cfg = decisionConfig[decision] || decisionConfig.pending;

  const mins = incident.offset_seconds != null
    ? `${Math.floor(incident.offset_seconds / 60)}'`
    : "";

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 dark:border-slate-700 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400">
        <Shield size={14} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {incident.trigger_reason || "Incident"}
          </span>
          {mins && (
            <span className="text-[10px] text-slate-400 font-mono">{mins}</span>
          )}
          <span className={`ml-auto rounded-full px-2 py-0.5 text-[9px] font-semibold ${cfg.color}`}>
            {cfg.label}
          </span>
        </div>
        {incident.ai_label && (
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
            AI: {incident.ai_label}
            {incident.ai_score != null && ` (${Math.round(incident.ai_score * 100)}%)`}
          </p>
        )}
      </div>
    </div>
  );
}
