/**
 * LiveModePage — session list entry point for Live Mode.
 * Product-quality card layout with search, filters, sort, and pagination.
 * Consistent with MatchList and Teams pages.
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Plus, Radio, Clock, CheckCircle, AlertTriangle, Play, StopCircle,
  Search, Monitor, Camera, Video, FileVideo, Wifi,
  Trash2, Eye, User, XCircle, Calendar,
} from "lucide-react";
import CreateLiveWizard from "../../components/wizards/CreateLiveWizard";
import DeleteSessionDialog from "../../components/live/DeleteSessionDialog";
import { getSourceLabel } from "../../utils/live/sourceConfig";
import { formatDate, formatDuration } from "../../utils/live/formatters";
import { PageContainer, Pagination, SubscriptionGateModal } from "../../components/ui";
import useAuth from "../../hooks/useAuth";
import useAccess from "../../hooks/useAccess";
import useSubscriptionGate from "../../hooks/useSubscriptionGate";
import * as liveApi from "../../api/live";

const PAGE_SIZE = 12;

const SORT_OPTIONS = [
  { value: "latest", label: "Latest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "incidents", label: "Most incidents" },
];

const statusConfig = {
  created:      { icon: Clock,         color: "text-amber-500 dark:text-amber-400",    bg: "bg-amber-50 dark:bg-amber-900/30",    badge: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400",       label: "Created" },
  running:      { icon: Radio,         color: "text-red-500 dark:text-red-400",         bg: "bg-red-50 dark:bg-red-900/30",         badge: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400",                label: "Initializing" },
  stream_ready: { icon: Radio,         color: "text-emerald-500 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-900/30", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400", label: "Live" },
  stopping:     { icon: StopCircle,    color: "text-yellow-500 dark:text-yellow-400",   bg: "bg-yellow-50 dark:bg-yellow-900/30",   badge: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400",    label: "Stopping" },
  stopped:      { icon: CheckCircle,   color: "text-emerald-500 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-900/30", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400", label: "Stopped" },
  failed:       { icon: AlertTriangle, color: "text-red-500 dark:text-red-400",         bg: "bg-red-50 dark:bg-red-900/30",         badge: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400",                label: "Failed" },
};

const SOURCE_ICONS = { screen: Monitor, camera: Camera, virtual_camera: Video, file_live: FileVideo, rtsp: Wifi };

/** Session queue cards — for MO overview */
const SESSION_QUEUES = [
  { key: "active",  label: "Active",  statuses: ["running", "stream_ready"], icon: Radio,         color: "emerald" },
  { key: "created", label: "Created", statuses: ["created"],                 icon: Clock,         color: "amber"   },
  { key: "stopped", label: "Stopped", statuses: ["stopped", "stopping"],     icon: CheckCircle,   color: "blue"    },
  { key: "failed",  label: "Failed",  statuses: ["failed"],                  icon: AlertTriangle, color: "red"     },
];

/* ── Signal Health Indicator ─────────────────────────────────────── */

function SignalIndicator({ lastHeartbeat }) {
  const ageSeconds = (Date.now() - new Date(lastHeartbeat).getTime()) / 1000;
  if (ageSeconds < 10) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">Signal OK</span>
      </div>
    );
  }
  if (ageSeconds < 30) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Signal Delayed</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
      <span className="text-[10px] text-red-600 dark:text-red-400 font-medium">No Signal</span>
    </div>
  );
}

/* ── Session Card ────────────────────────────────────────────────── */

function SessionCard({ session, user, onDelete, compact }) {
  const cfg = statusConfig[session.status] || statusConfig.created;
  const Icon = cfg.icon;
  const SrcIcon = SOURCE_ICONS[session.source_type] || Monitor;
  const homeShort = session.home_team_detail?.short_name?.toUpperCase();
  const awayShort = session.away_team_detail?.short_name?.toUpperCase();
  const matchLabel = homeShort && awayShort ? `${homeShort} vs ${awayShort}` : null;
  const isActive = ["running", "stream_ready"].includes(session.status);
  const isOwnSession = String(session.created_by) === String(user?.id);
  const canDelete = ["stopped", "failed", "created"].includes(session.status);

  return (
    <div className={`group relative rounded-2xl border bg-white dark:bg-slate-800/70 hover:shadow-lg hover:shadow-blue-600/5 transition-all flex flex-col ${
      isActive
        ? "border-emerald-300 dark:border-emerald-700 ring-1 ring-emerald-200/50 dark:ring-emerald-800/30"
        : "border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700"
    }`}>
      <Link
        to={`/app/live-mode/session/${session.id}`}
        className="flex-1 p-4 flex flex-col"
      >
        {/* Top row: status + badge */}
        <div className="flex items-center justify-between mb-3">
          <div className={`rounded-full p-2 ${cfg.bg}`}>
            <Icon size={16} className={`${cfg.color} ${isActive ? "animate-pulse" : ""}`} />
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cfg.badge}`}>
            {cfg.label}
          </span>
        </div>

        {/* Title */}
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate mb-1">
          {session.name || `Session #${session.id}`}
        </h3>

        {/* Match / teams strip */}
        {matchLabel && (
          <p className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 mb-2">
            {matchLabel}
          </p>
        )}

        {/* Started by */}
        {session.created_by_name && (
          <p className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 mb-2">
            <User size={10} />
            {isOwnSession ? "You" : session.created_by_name}
          </p>
        )}

        {/* Meta row */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mb-3">
          <span>{formatDate(session.created_at)}</span>
          {session.full_recording_duration_seconds > 0 && (
            <span>{formatDuration(session.full_recording_duration_seconds)}</span>
          )}
          <span className="flex items-center gap-1">
            <SrcIcon size={11} />
            {getSourceLabel(session.source_type)}
          </span>
          {!compact && session.visibility && session.visibility !== "private" && (
            <span className={`inline-flex items-center gap-0.5 ${
              session.visibility === "public"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-blue-500 dark:text-blue-400"
            }`}>
              {session.visibility === "public" ? "Public" : "Org"}
            </span>
          )}
        </div>

        {/* Signal health for active sessions */}
        {isActive && session.last_heartbeat_at && (
          <div className="mb-2">
            <SignalIndicator lastHeartbeat={session.last_heartbeat_at} />
          </div>
        )}

        {/* Stats row */}
        <div className="mt-auto flex items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-700/50">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            <strong className="text-slate-700 dark:text-slate-300">{session.total_incidents ?? 0}</strong> incident{(session.total_incidents ?? 0) !== 1 ? "s" : ""}
          </span>
          {(session.pending_incidents ?? 0) > 0 && (
            <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
              {session.pending_incidents} pending
            </span>
          )}
          {!compact && (session.total_events ?? 0) > 0 && (
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {session.total_events} event{session.total_events !== 1 ? "s" : ""}
            </span>
          )}
          <span className="flex-1" />
          {isActive && !isOwnSession ? (
            <span className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              <Eye size={13} /> Watch
            </span>
          ) : (
            <Play size={14} className="text-slate-300 dark:text-slate-600 group-hover:text-blue-500 transition" />
          )}
        </div>
      </Link>

      {/* Delete button (outside the Link to prevent navigation) */}
      {canDelete && (
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(session); }}
          className="absolute top-3 right-14 p-1.5 rounded-lg text-slate-300 dark:text-slate-600 opacity-0 group-hover:opacity-100 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
          title="Delete session"
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
}

/* ── Main Page ───────────────────────────────────────────────────── */

export default function LiveModePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { roleName } = useAccess();
  const { isPremium, gate, gateModal } = useSubscriptionGate();
  const isMO = roleName === "referee";
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [search, setSearch] = useState("");
  const [activeQueue, setActiveQueue] = useState(null);
  const [sortBy, setSortBy] = useState("latest");
  const [page, setPage] = useState(1);

  const fetchSessions = useCallback(async () => {
    try {
      const { data } = await liveApi.getSessions();
      setSessions(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  // Auto-refresh every 5s when there are active sessions
  useEffect(() => {
    const hasActive = sessions.some((s) => ["running", "stream_ready"].includes(s.status));
    if (!hasActive) return;
    const timer = setInterval(fetchSessions, 5000);
    return () => clearInterval(timer);
  }, [sessions, fetchSessions]);

  /* Queue counts for MO summary cards */
  const queueCounts = useMemo(() => {
    const counts = {};
    SESSION_QUEUES.forEach((q) => {
      counts[q.key] = sessions.filter((s) => q.statuses.includes(s.status)).length;
    });
    return counts;
  }, [sessions]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await liveApi.deleteSession(deleteTarget.id);
      await fetchSessions();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to delete session.");
    } finally {
      setDeleteTarget(null);
    }
  };

  // Filter + search + sort
  const filtered = useMemo(() => {
    let items = [...sessions];

    // Queue filter
    if (activeQueue) {
      const queue = SESSION_QUEUES.find((q) => q.key === activeQueue);
      if (queue) items = items.filter((s) => queue.statuses.includes(s.status));
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.home_team_detail?.name || "").toLowerCase().includes(q) ||
        (s.away_team_detail?.name || "").toLowerCase().includes(q) ||
        (s.created_by_name || "").toLowerCase().includes(q)
      );
    }
    if (sortBy === "latest") items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    else if (sortBy === "oldest") items.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    else if (sortBy === "incidents") items.sort((a, b) => (b.total_incidents || 0) - (a.total_incidents || 0));
    return items;
  }, [sessions, activeQueue, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset page on filter change
  useEffect(() => { setPage(1); }, [activeQueue, search, sortBy]);

  // ── Loading state ─────────────────────────────────────────────────
  if (loading) {
    return (
      <PageContainer>
        <div className="flex flex-col items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Loading sessions…</p>
        </div>
      </PageContainer>
    );
  }

  return (
    <>
    {showCreate && (
      <PageContainer className="py-8">
        <CreateLiveWizard onClose={() => setShowCreate(false)} />
      </PageContainer>
    )}
    {!showCreate && (
    <PageContainer>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-200">
            {isMO ? "My Sessions" : "Live Control"}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isMO
              ? "Your live sessions and flagged incidents."
              : "Manage live match sessions and review flagged incidents."}
          </p>
        </div>
        {isMO && (
          <Link
            to="/app/my-matches"
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-lg shadow-blue-600/20 self-start sm:self-auto"
          >
            <Calendar size={16} />
            Assigned Fixtures
          </Link>
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 dark:hover:text-red-300 transition">
            <XCircle size={16} />
          </button>
        </div>
      )}

      {/* ── Session count + queue cards ── */}
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {filtered.length} session{filtered.length !== 1 ? "s" : ""}
          {activeQueue && (
            <span className="ml-1">
              &middot; showing <span className="font-medium text-slate-700 dark:text-slate-200">
                {SESSION_QUEUES.find((q) => q.key === activeQueue)?.label}
              </span>
            </span>
          )}
        </p>
        {!isMO && (
          <button
            onClick={() => isPremium ? setShowCreate(true) : gate("Live Sessions")}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-lg shadow-blue-600/20"
          >
            <Plus size={16} />
            New Session
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50 mb-5">
        <button
          onClick={() => setActiveQueue(null)}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
            !activeQueue
              ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
              : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          All
          <span className="ml-0.5 text-[10px] opacity-60">{Object.values(queueCounts).reduce((a, b) => a + b, 0)}</span>
        </button>
        {SESSION_QUEUES.map((q) => {
          const Icon = q.icon;
          const count = queueCounts[q.key];
          const isActive = activeQueue === q.key;
          return (
            <button
              key={q.key}
              onClick={() => setActiveQueue(isActive ? null : q.key)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                isActive
                  ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={13} />
              {q.label}
              <span className="ml-0.5 text-[10px] opacity-60">{count}</span>
            </button>
          );
        })}
      </div>
      {/* Search & Sort bar */}
      <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur-sm dark:border-slate-700/50 dark:bg-slate-800/60 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sessions, teams, users…"
            className="w-full rounded-lg border-0 bg-slate-50 dark:bg-slate-700/50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:text-slate-200 dark:placeholder:text-slate-500"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="ml-auto rounded-lg border-0 bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:text-slate-300"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {(activeQueue || search.trim()) && (
          <button
            onClick={() => { setActiveQueue(null); setSearch(""); setSortBy("latest"); }}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
          >
            <XCircle size={13} /> Clear
          </button>
        )}
      </div>

      {/* Sessions grid */}
      {paginated.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-blue-50 to-slate-100 dark:from-blue-900/30 dark:to-slate-700">
            <Radio size={36} className="text-slate-400 dark:text-slate-500" />
          </div>
          <h3 className="text-lg font-bold text-slate-800 dark:text-white">
            {sessions.length === 0 ? "No live sessions yet" : "No sessions match your filters"}
          </h3>
          <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {sessions.length === 0
              ? isMO
                ? "Sessions will appear here once you start one from your assigned fixtures."
                : "Start your first live session to monitor a match in real-time and flag incidents for AI foul review."
              : "Try adjusting your search or filters to find what you're looking for."}
          </p>
          {sessions.length === 0 && !isMO && (
            <button
              onClick={() => isPremium ? setShowCreate(true) : gate("Live Sessions")}
              className="mt-6 flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-lg shadow-blue-600/20"
            >
              <Plus size={16} />
              Start Your First Session
            </button>
          )}
          {sessions.length > 0 && search && (
            <button
              onClick={() => { setSearch(""); setStatusFilter("all"); }}
              className="mt-4 text-sm text-blue-600 dark:text-blue-400 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginated.map((s) => (
              <SessionCard key={s.id} session={s} user={user} onDelete={setDeleteTarget} compact={isMO} />
            ))}
          </div>

          {/* Shared Pagination component */}
          <Pagination
            page={page}
            totalPages={totalPages}
            count={filtered.length}
            onPageChange={setPage}
            className="mt-6"
          />
        </>
      )}

      <DeleteSessionDialog
        open={!!deleteTarget}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <SubscriptionGateModal {...gateModal} />
    </PageContainer>
    )}
    </>
  );
}
