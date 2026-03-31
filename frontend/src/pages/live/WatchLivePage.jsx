/**
 * WatchLivePage — browse & watch public running live sessions in your org.
 * Accessible to all org members (analyst, referee, org_admin).
 */
import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Radio,
  Eye,
  Loader2,
  Users,
  Swords,
  Clock,
  AlertTriangle,
  Signal,
  MonitorPlay,
} from "lucide-react";
import { getWatchableSessions } from "../../api/live";
import Header from "../../components/layout/Header";
import { PageContainer } from "../../components/ui";

export default function WatchLivePage() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    getWatchableSessions()
      .then(({ data }) => setSessions(data))
      .catch(() => setError("Failed to load live sessions."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh every 8s
  useEffect(() => {
    const iv = setInterval(() => {
      getWatchableSessions()
        .then(({ data }) => setSessions(data))
        .catch(() => {});
    }, 8000);
    return () => clearInterval(iv);
  }, []);

  return (
    <>
      <Header title="Watch Live" />
      <PageContainer className="space-y-6">

        {/* Hero */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-rose-50 via-white to-blue-50 p-6 shadow-sm dark:border-slate-700 dark:from-slate-800 dark:via-slate-800 dark:to-slate-800">
          <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-rose-100/50 blur-2xl dark:bg-rose-900/20" />
          <div className="relative flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 dark:bg-rose-900/40">
              <MonitorPlay size={28} className="text-rose-600 dark:text-rose-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                Watch Live Matches
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Watch ongoing live sessions shared by match officials and admins in your organization.
              </p>
            </div>
            <div className="sm:ml-auto flex items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-600 dark:border-rose-800 dark:bg-rose-900/30 dark:text-rose-400">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                {sessions.length} Live Now
              </span>
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 py-16">
            <AlertTriangle size={32} className="text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">{error}</p>
          </div>
        ) : sessions.length === 0 ? (
          <EmptyWatch />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sessions.map((s) => (
              <WatchSessionCard
                key={s.id}
                session={s}
                onWatch={() => navigate(`/app/watch-live/${s.id}`)}
              />
            ))}
          </div>
        )}
      </PageContainer>
    </>
  );
}

/* ── Watch Session Card ──────────────────────────────────────────────── */

function WatchSessionCard({ session, onWatch }) {
  const home = session.home_team_detail;
  const away = session.away_team_detail;
  const hasTeams = home?.name || away?.name;
  const isStreamReady = session.status === "stream_ready";

  const elapsed = session.started_at
    ? Math.floor((Date.now() - new Date(session.started_at).getTime()) / 60000)
    : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onWatch}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onWatch(); } }}
      className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-lg hover:border-rose-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-rose-600 cursor-pointer focus:outline-none focus:ring-2 focus:ring-rose-400/60 overflow-hidden"
    >
      {/* Live preview thumbnail */}
      <div className="relative h-36 bg-slate-900 flex items-center justify-center overflow-hidden">
        {session.preview_frame_url ? (
          <img
            src={session.preview_frame_url}
            alt="Live preview"
            className="h-full w-full object-cover opacity-90 group-hover:opacity-100 transition"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-slate-500">
            <MonitorPlay size={32} className="text-slate-600" />
            <span className="text-[10px] text-slate-500">Preview not available</span>
          </div>
        )}
        {/* Overlay badges */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          <span className="flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
          {isStreamReady && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-medium text-white">
              <Signal size={10} /> Stream Active
            </span>
          )}
        </div>
        {elapsed != null && (
          <span className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
            <Clock size={10} /> {elapsed}m
          </span>
        )}
      </div>

      {/* Card body */}
      <div className="flex-1 p-4 space-y-2">
        {/* Session name */}
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate group-hover:text-rose-600 dark:group-hover:text-rose-400 transition">
          {session.name || `Live Session #${session.id}`}
        </h3>

        {/* Teams */}
        {hasTeams && (
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-1.5">
            <Swords size={12} className="shrink-0 text-slate-400 dark:text-slate-500" />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
              {home?.name || "TBD"}
            </span>
            <span className="text-[10px] text-slate-400">vs</span>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
              {away?.name || "TBD"}
            </span>
          </div>
        )}

        {/* Meta row */}
        <div className="flex items-center gap-3 text-[10px] text-slate-400 dark:text-slate-500">
          <span className="flex items-center gap-1">
            <Users size={10} /> {session.created_by_name || "Unknown"}
          </span>
          {session.total_events > 0 && (
            <span>{session.total_events} event{session.total_events !== 1 ? "s" : ""}</span>
          )}
          {session.total_incidents > 0 && (
            <span className="text-amber-500 dark:text-amber-400">
              {session.total_incidents} incident{session.total_incidents !== 1 ? "s" : ""}
            </span>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center gap-2 border-t border-slate-100 dark:border-slate-700 px-4 py-2.5">
        <Eye size={14} className="text-rose-500 dark:text-rose-400" />
        <span className="text-xs font-medium text-rose-600 dark:text-rose-400 group-hover:underline">
          Watch Now
        </span>
      </div>
    </div>
  );
}

/* ── Empty State ─────────────────────────────────────────────────────── */

function EmptyWatch() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="flex flex-col items-center gap-4 py-20 px-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-700">
          <Radio size={28} className="text-slate-400 dark:text-slate-500" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No Live Sessions Right Now
          </h3>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            When a match official or admin starts a live session and makes it public, it will appear here for you to watch in real-time.
          </p>
        </div>
      </div>
    </div>
  );
}
