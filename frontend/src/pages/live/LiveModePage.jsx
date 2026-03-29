/**
 * LiveModePage — session list entry point for Live Mode.
 * Product-quality card layout with search, filters, sort, and pagination.
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Plus, Radio, Clock, CheckCircle, AlertTriangle, Play, StopCircle,
  Search, ChevronLeft, ChevronRight, Monitor, Camera, Video, FileVideo, Wifi,
  Trash2, Eye, User,
} from "lucide-react";
import CreateSessionDialog from "../../components/live/CreateSessionDialog";
import { getSourceLabel } from "../../utils/live/sourceConfig";
import useAuth from "../../hooks/useAuth";
import * as liveApi from "../../api/live";

const PAGE_SIZE = 12;

const statusConfig = {
  created: { icon: Clock, color: "text-amber-500 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-900/30", badge: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400", label: "Created" },
  running: { icon: Radio, color: "text-red-500 dark:text-red-400", bg: "bg-red-50 dark:bg-red-900/30", badge: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400", label: "Initializing" },
  stream_ready: { icon: Radio, color: "text-emerald-500 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-900/30", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400", label: "Live" },
  stopping: { icon: StopCircle, color: "text-yellow-500 dark:text-yellow-400", bg: "bg-yellow-50 dark:bg-yellow-900/30", badge: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400", label: "Stopping" },
  stopped: { icon: CheckCircle, color: "text-emerald-500 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-900/30", badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400", label: "Stopped" },
  failed: { icon: AlertTriangle, color: "text-red-500 dark:text-red-400", bg: "bg-red-50 dark:bg-red-900/30", badge: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400", label: "Failed" },
};

const SOURCE_ICONS = { screen: Monitor, camera: Camera, virtual_camera: Video, file_live: FileVideo, rtsp: Wifi };

function SignalIndicator({ lastHeartbeat }) {
  const ageSeconds = (Date.now() - new Date(lastHeartbeat).getTime()) / 1000;
  if (ageSeconds < 10) {
    return (
      <div className="flex items-center gap-1.5 mb-2">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">Signal OK</span>
      </div>
    );
  }
  if (ageSeconds < 30) {
    return (
      <div className="flex items-center gap-1.5 mb-2">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Signal Delayed</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5 mb-2">
      <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
      <span className="text-[10px] text-red-600 dark:text-red-400 font-medium">No Signal</span>
    </div>
  );
}

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function formatDuration(seconds) {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}m ${s}s`;
}

export default function LiveModePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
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

  const handleCreate = async (name) => {
    setCreating(true);
    try {
      const { data } = await liveApi.createSession({ name });
      navigate(`/live-mode/session/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to create session.");
    } finally {
      setCreating(false);
      setShowCreate(false);
    }
  };

  // Filter + search + sort
  const filtered = useMemo(() => {
    let items = [...sessions];
    // Status filter
    if (statusFilter === "active") {
      items = items.filter((s) => ["running", "stream_ready"].includes(s.status));
    } else if (statusFilter !== "all") {
      items = items.filter((s) => s.status === statusFilter);
    }
    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.home_team_detail?.name || "").toLowerCase().includes(q) ||
        (s.away_team_detail?.name || "").toLowerCase().includes(q) ||
        (s.created_by_name || "").toLowerCase().includes(q)
      );
    }
    // Sort
    if (sortBy === "latest") items.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    else if (sortBy === "oldest") items.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    else if (sortBy === "incidents") items.sort((a, b) => (b.total_incidents || 0) - (a.total_incidents || 0));
    return items;
  }, [sessions, statusFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset page on filter change
  useEffect(() => { setPage(1); }, [statusFilter, search, sortBy]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-200">Live Mode</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage live match sessions and review flagged incidents.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-lg shadow-blue-600/20"
        >
          <Plus size={16} />
          New Session
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 flex items-center gap-2">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      {/* Toolbar: search + filters + sort */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sessions…"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 pl-9 pr-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>
        {/* Status filter pills */}
        <div className="flex items-center gap-1.5">
          {["all", "active", "stopped", "created", "failed"].map((f) => {
            const label = f === "all" ? "All" : f === "active" ? "Active" : statusConfig[f]?.label || f;
            return (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === f
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        {/* Sort */}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 focus:border-blue-500 focus:outline-none"
        >
          <option value="latest">Latest first</option>
          <option value="oldest">Oldest first</option>
          <option value="incidents">Most incidents</option>
        </select>
      </div>

      {/* Sessions grid */}
      {paginated.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="rounded-full bg-slate-100 dark:bg-slate-800 p-5 mb-4">
            <Radio size={32} className="text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">
            {sessions.length === 0
              ? 'No live sessions yet. Click "New Session" to start monitoring a match.'
              : "No sessions match your filters."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginated.map((s) => {
            const cfg = statusConfig[s.status] || statusConfig.created;
            const Icon = cfg.icon;
            const SrcIcon = SOURCE_ICONS[s.source_type] || Monitor;
            const homeShort = s.home_team_detail?.short_name?.toUpperCase();
            const awayShort = s.away_team_detail?.short_name?.toUpperCase();
            const matchLabel = homeShort && awayShort ? `${homeShort} vs ${awayShort}` : null;
            const isActive = ["running", "stream_ready"].includes(s.status);
            const isOwnSession = String(s.created_by) === String(user?.id);
            return (
              <Link
                key={s.id}
                to={`/live-mode/session/${s.id}`}
                className={`group rounded-2xl border bg-white dark:bg-slate-800/70 p-4 hover:shadow-lg hover:shadow-blue-600/5 transition-all ${
                  isActive
                    ? "border-emerald-300 dark:border-emerald-700 ring-1 ring-emerald-200/50 dark:ring-emerald-800/30"
                    : "border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700"
                }`}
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
                  {s.name || `Session #${s.id}`}
                </h3>

                {/* Match / teams strip */}
                {matchLabel && (
                  <p className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 mb-2">
                    {matchLabel}
                  </p>
                )}

                {/* Started by */}
                {s.created_by_name && (
                  <p className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 mb-2">
                    <User size={10} />
                    {isOwnSession ? "You" : s.created_by_name}
                  </p>
                )}

                {/* Meta row */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                  <span>{formatDate(s.created_at)}</span>
                  {s.full_recording_duration_seconds > 0 && (
                    <span>{formatDuration(s.full_recording_duration_seconds)}</span>
                  )}
                  <span className="flex items-center gap-1">
                    <SrcIcon size={11} />
                    {getSourceLabel(s.source_type)}
                  </span>
                </div>

                {/* Signal health for active sessions */}
                {isActive && s.last_heartbeat_at && (
                  <SignalIndicator lastHeartbeat={s.last_heartbeat_at} />
                )}

                {/* Stats row */}
                <div className="flex items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-700/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-700 dark:text-slate-300">{s.total_incidents ?? 0}</strong> incident{(s.total_incidents ?? 0) !== 1 ? "s" : ""}
                  </span>
                  {(s.pending_incidents ?? 0) > 0 && (
                    <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                      {s.pending_incidents} pending
                    </span>
                  )}
                  {(s.total_events ?? 0) > 0 && (
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {s.total_events} event{s.total_events !== 1 ? "s" : ""}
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
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 transition"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Page {page} of {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 transition"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      <CreateSessionDialog
        open={showCreate}
        onConfirm={handleCreate}
        onCancel={() => setShowCreate(false)}
        loading={creating}
      />
    </div>
  );
}
