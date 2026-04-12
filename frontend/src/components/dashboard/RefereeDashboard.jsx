import { useEffect, useState, useCallback, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getSessions } from "../../api/live";
import { listMatches } from "../../api/matches";
import {
  Radio,
  Play,
  Eye,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldAlert,
  CalendarDays,
  Trophy,
  Clock,
  Swords,
} from "lucide-react";
import useAuth from "../../hooks/useAuth";

const STATUS_STYLE = {
  running:      { bg: "bg-red-50 dark:bg-red-900/30", border: "border-red-200 dark:border-red-800/60", dot: "bg-red-500", text: "text-red-700 dark:text-red-300", label: "Live" },
  stream_ready: { bg: "bg-amber-50 dark:bg-amber-900/30", border: "border-amber-200 dark:border-amber-800/60", dot: "bg-amber-500", text: "text-amber-700 dark:text-amber-300", label: "Ready" },
  created:      { bg: "bg-blue-50 dark:bg-blue-900/30", border: "border-blue-200 dark:border-blue-800/60", dot: "bg-blue-500", text: "text-blue-700 dark:text-blue-300", label: "Created" },
  stopped:      { bg: "bg-slate-50 dark:bg-slate-800", border: "border-slate-200 dark:border-slate-600/60", dot: "bg-slate-400", text: "text-slate-600 dark:text-slate-300", label: "Stopped" },
  stopping:     { bg: "bg-slate-50 dark:bg-slate-800", border: "border-slate-200 dark:border-slate-600/60", dot: "bg-slate-400", text: "text-slate-600 dark:text-slate-300", label: "Stopping" },
  failed:       { bg: "bg-red-50 dark:bg-red-900/30", border: "border-red-200 dark:border-red-800/60", dot: "bg-red-500", text: "text-red-700 dark:text-red-300", label: "Failed" },
};

export default function RefereeDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [fixtures, setFixtures] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchSessions = useCallback(() => {
    return getSessions()
      .then(({ data }) => setSessions(data))
      .catch(() => {});
  }, []);

  const fetchFixtures = useCallback(() => {
    const HIDDEN = ["completed", "finalized", "published", "failed", "cancelled"];
    return listMatches("all")
      .then(({ data }) => {
        const all = Array.isArray(data) ? data : data.results || [];
        setFixtures(all.filter((f) => !HIDDEN.includes(f.status)));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([fetchSessions(), fetchFixtures()]).finally(() => setLoading(false));
  }, [fetchSessions, fetchFixtures]);

  /* Derived */
  const activeSessions = useMemo(
    () => sessions.filter((s) => ["running", "stream_ready", "created"].includes(s.status)),
    [sessions],
  );
  const completedSessions = useMemo(
    () => sessions.filter((s) => ["stopped", "stopping"].includes(s.status))
        .sort((a, b) => new Date(b.ended_at || b.updated_at) - new Date(a.ended_at || a.updated_at))
        .slice(0, 6),
    [sessions],
  );

  const totalIncidents = useMemo(() => sessions.reduce((s, x) => s + (x.total_incidents || 0), 0), [sessions]);
  const pendingIncidents = useMemo(() => sessions.reduce((s, x) => s + (x.pending_incidents || 0), 0), [sessions]);
  const reviewedIncidents = useMemo(() => sessions.reduce((s, x) => s + (x.reviewed_incidents || 0), 0), [sessions]);

  const formatDate = (d) => d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

  return (
    <div className="space-y-5">
      {/* ── Hero ── */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            {user?.organization_logo && (
              <img src={user.organization_logo} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-600" />
            )}
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Welcome back, {user?.first_name || user?.username}
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {user?.organization_name || "Your officiating workspace"}
              </p>
            </div>
          </div>
        </div>
        <Link to="/app/my-matches" className="btn-primary shrink-0 px-4 py-2 text-sm">
          <CalendarDays size={15} /> View All Fixtures
        </Link>
      </section>

      {/* ── KPI Row ── */}
      {!loading && (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          <KpiCard icon={Trophy} label="Fixtures" value={fixtures.length} />
          <KpiCard icon={Radio} label="Sessions" value={sessions.length} />
          <KpiCard icon={ShieldAlert} label="Incidents" value={totalIncidents} accent={pendingIncidents > 0 ? "amber" : null} sub={pendingIncidents > 0 ? `${pendingIncidents} pending` : null} />
          <KpiCard icon={CheckCircle2} label="Reviewed" value={reviewedIncidents} />
        </div>
      )}

      {/* ── Assigned Fixtures ── */}
      {!loading && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
              <Trophy size={15} className="text-slate-400" /> Assigned Fixtures
              <span className="text-[11px] font-normal text-slate-400">{fixtures.length}</span>
            </h2>
            {fixtures.length > 4 && (
              <Link to="/app/my-matches" className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
                View all <ArrowRight size={12} />
              </Link>
            )}
          </div>

          {fixtures.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 max-w-md mx-auto">
              <div className="flex flex-col items-center gap-2 py-12 px-6 text-center">
                <Trophy size={28} className="text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No fixtures assigned yet</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Your competition manager will assign fixtures to you.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {fixtures.slice(0, 6).map((f) => (
                <FixtureCard key={f.id} fixture={f} navigate={navigate} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Active Sessions ── */}
      {!loading && activeSessions.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" /> Active Sessions
            <span className="text-[11px] font-normal text-slate-400">{activeSessions.length}</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {activeSessions.map((s) => (
              <SessionCard key={s.id} session={s} navigate={navigate} formatDate={formatDate} />
            ))}
          </div>
        </section>
      )}

      {/* ── Recent Completed Sessions ── */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-white">Recent Sessions</h2>
          {sessions.length > 6 && (
            <Link to="/app/live-mode" className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
              View all <ArrowRight size={12} />
            </Link>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 max-w-md mx-auto">
            <div className="flex flex-col items-center gap-2 py-12 px-6 text-center">
              <Radio size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No live sessions yet</p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {fixtures.length > 0
                  ? "Select an assigned fixture to start a live session."
                  : "Once you're assigned a fixture, you can start a live session from it."}
              </p>
              {fixtures.length > 0 && (
                <Link to="/app/my-matches" className="btn-primary px-4 py-1.5 text-xs mt-1">
                  <CalendarDays size={14} /> View Fixtures
                </Link>
              )}
            </div>
          </div>
        ) : completedSessions.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-400 dark:text-slate-500">No completed sessions yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {completedSessions.map((s) => (
              <SessionCard key={s.id} session={s} navigate={navigate} formatDate={formatDate} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ── Sub-components ── */

function KpiCard({ icon: Icon, label, value, accent, sub }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-700">
          <Icon size={15} className="text-slate-500 dark:text-slate-400" />
        </div>
        <div className="min-w-0">
          <p className="text-lg font-bold text-slate-800 dark:text-white leading-none">{value}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{label}</p>
        </div>
      </div>
      {sub && (
        <p className={`mt-1.5 text-[10px] font-medium ${accent === "amber" ? "text-amber-600 dark:text-amber-400" : "text-slate-400"}`}>
          {sub}
        </p>
      )}
    </div>
  );
}

function SessionCard({ session: s, navigate, formatDate }) {
  const style = STATUS_STYLE[s.status] || STATUS_STYLE.stopped;
  const isActive = ["running", "stream_ready", "created"].includes(s.status);
  const home = s.home_team_detail?.name;
  const away = s.away_team_detail?.name;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/app/live-mode/session/${s.id}`)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/app/live-mode/session/${s.id}`); } }}
      className={`group flex flex-col rounded-xl border ${style.border} bg-white shadow-sm transition hover:shadow-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:bg-slate-800`}
    >
      <div className="flex-1 px-4 py-3.5">
        {/* Title + status */}
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radio size={16} className={style.text} />
            <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
              {s.name || `Session #${s.id}`}
            </p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.text}`}>
            {isActive && <span className={`h-1.5 w-1.5 rounded-full ${style.dot} animate-pulse`} />}
            {style.label}
          </span>
        </div>

        {/* Teams */}
        {(home || away) && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            {home || "TBD"} vs {away || "TBD"}
          </p>
        )}

        {/* Stats row */}
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          {s.total_incidents > 0 && (
            <span className="inline-flex items-center gap-1">
              <ShieldAlert size={11} className="text-amber-500" />
              {s.total_incidents} incident{s.total_incidents !== 1 ? "s" : ""}
              {s.pending_incidents > 0 && <span className="text-red-500 font-medium">({s.pending_incidents} pending)</span>}
            </span>
          )}
          {s.total_events > 0 && (
            <span>{s.total_events} event{s.total_events !== 1 ? "s" : ""}</span>
          )}
        </div>

        {/* Date */}
        <div className="mt-2 flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
          <CalendarDays size={10} />
          {isActive ? `Started ${formatDate(s.started_at || s.created_at)}` : formatDate(s.ended_at || s.updated_at)}
        </div>
      </div>

      {/* Action */}
      <div className="flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-700/50 px-4 py-2">
        {isActive ? (
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/app/live-mode/session/${s.id}`); }}
            className="btn-secondary border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-900/30 px-2.5 py-1 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <Play size={12} /> Resume
          </button>
        ) : (
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/app/live-mode/session/${s.id}`); }}
            className="btn-secondary border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1 text-[11px] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            <Eye size={12} /> Review
          </button>
        )}
      </div>
    </div>
  );
}

function FixtureCard({ fixture: f, navigate }) {
  const statusColors = {
    draft: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    scheduled: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
    uploaded: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
    in_review: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
    finalized: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  };
  const statusLabel = (f.status || "draft").replace(/_/g, " ");
  const kickoff = f.scheduled_kickoff
    ? new Date(f.scheduled_kickoff).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;
  const isOverdue = ["scheduled", "draft"].includes(f.status) && f.scheduled_kickoff && new Date(f.scheduled_kickoff) < new Date();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/app/live-control/${f.id}`)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/app/live-control/${f.id}`); } }}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md hover:border-blue-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-700"
    >
      <div className="flex-1 px-4 py-3.5">
        <div className="flex items-start justify-between gap-2 mb-2">
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400">
            {f.title || "Untitled Fixture"}
          </p>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${statusColors[f.status] || statusColors.draft}`}>
            {statusLabel}
          </span>
        </div>

        {/* Team matchup */}
        {(() => {
          const ta = f.team_assignments || [];
          const t1 = ta.find((a) => a.slot === 1)?.team_name || f.team_1_name;
          const t2 = ta.find((a) => a.slot === 2)?.team_name || f.team_2_name;
          return (t1 || t2) ? (
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-1.5 mb-2">
              <Swords size={12} className="shrink-0 text-slate-400 dark:text-slate-500" />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">{t1 || "TBD"}</span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500">vs</span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">{t2 || "TBD"}</span>
            </div>
          ) : null;
        })()}

        {f.competition && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">{f.competition}{f.stage ? ` — ${f.stage}` : ""}</p>
        )}
        {kickoff && (
          <div className={`flex items-center gap-1 text-[11px] ${isOverdue ? "text-orange-500 dark:text-orange-400" : "text-slate-400 dark:text-slate-500"}`}>
            <Clock size={10} /> {kickoff}
            {isOverdue && <span className="ml-1 font-semibold">· Overdue</span>}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-700/50 px-4 py-2">
        <button
          onClick={(e) => { e.stopPropagation(); navigate(`/app/live-control/${f.id}`); }}
          className="btn-secondary px-2.5 py-1 text-[11px]"
        >
          <Play size={12} /> Go Live
        </button>
      </div>
    </div>
  );
}
