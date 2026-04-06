/**
 * Analyst Dashboard — focused on assigned matches, my uploads, and workflow progress.
 */
import { useEffect, useState, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { listMatches } from "../../api/matches";
import { startAnalysis } from "../../api/analysis";
import {
  ClipboardList, ArrowRight, Film, Eye, AlertTriangle,
  CheckCircle2, Clock, Loader2, Upload, UserCheck,
  BarChart3, FileSearch,
} from "lucide-react";
import useAuth from "../../hooks/useAuth";
import useAccess from "../../hooks/useAccess";

const STATUS_BADGE = {
  uploaded: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  processing: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  failed: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  draft: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  scheduled: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
};

export default function AnalystDashboard() {
  const { user } = useAuth();
  const { assignedMatchIds } = useAccess();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState(null);

  const fetchMatches = useCallback(() => {
    return listMatches()
      .then(({ data }) => setMatches(data.results || data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchMatches().finally(() => setLoading(false));
  }, [fetchMatches]);

  const assignedSet = useMemo(
    () => new Set(assignedMatchIds || []),
    [assignedMatchIds],
  );

  const counts = useMemo(() => {
    let myUploads = 0, assigned = 0;
    let uploaded = 0, processing = 0, review = 0, completed = 0, failed = 0;

    matches.forEach((m) => {
      if (m.uploaded_by === user?.id) myUploads++;
      else if (assignedSet.has(m.id)) assigned++;

      if (m.status === "uploaded") uploaded++;
      else if (m.status === "processing") processing++;
      else if (m.status === "failed") failed++;

      if (m.status === "completed") completed++;
      if (m.workflow_state === "review") review++;
    });
    return { myUploads, assigned, uploaded, processing, review, completed, failed, total: matches.length };
  }, [matches, user?.id, assignedSet]);

  const recentMatches = useMemo(() =>
    [...matches].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 8),
    [matches],
  );

  const handleRetry = async (matchId) => {
    setRetryingId(matchId);
    try {
      await startAnalysis(matchId);
      await fetchMatches();
    } catch {} finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
        <div className="flex flex-col gap-5 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              {user?.organization_logo && (
                <img src={user.organization_logo} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-600" />
              )}
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                  Welcome back, {user?.first_name || user?.username}
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {user?.organization_name ? `${user.organization_name} — ` : ""}Your analysis workspace.
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                <ClipboardList size={10} className="mr-1" /> Analyst
              </span>
            </div>
          </div>
          <Link to="/app/matches" className="btn-primary shrink-0 px-4 py-2 text-sm">
            <Eye size={15} /> View All Matches
          </Link>
        </div>
      </section>

      {/* Source KPIs — My Uploads vs Assigned */}
      {!loading && (
        <div className="grid gap-3 grid-cols-2">
          <KpiCard icon={Upload} label="My Uploads" value={counts.myUploads} color="blue"
            sub={<Link to="/app/matches" className="text-[10px] text-blue-500 hover:underline">View &rarr;</Link>} />
          <KpiCard icon={UserCheck} label="Assigned to Me" value={counts.assigned} color="indigo"
            sub={<Link to="/app/my-matches" className="text-[10px] text-indigo-500 hover:underline">View &rarr;</Link>} />
        </div>
      )}

      {/* Workflow KPIs */}
      {!loading && counts.total > 0 && (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          <KpiCard icon={Clock} label="Awaiting Analysis" value={counts.uploaded} color="amber" />
          <KpiCard icon={Loader2} label="Processing" value={counts.processing} color="blue" />
          <KpiCard icon={FileSearch} label="In Review" value={counts.review} color="amber" />
          <KpiCard icon={CheckCircle2} label="Completed" value={counts.completed} color="emerald" />
          <KpiCard icon={AlertTriangle} label="Failed" value={counts.failed} color="red" />
        </div>
      )}

      {/* Recent Matches */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Recent Matches</h2>
          <Link to="/app/matches" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
            View all <ArrowRight size={14} />
          </Link>
        </div>
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : recentMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-600/60 dark:bg-slate-800 max-w-md mx-auto">
            <div className="flex flex-col items-center gap-3 py-14 px-6 text-center">
              <Film size={32} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No matches available</p>
              <p className="text-xs text-slate-400 dark:text-slate-500">Matches will appear here when assigned to you or when you upload them.</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {recentMatches.map((m) => {
              const isAssigned = assignedSet.has(m.id) && m.uploaded_by !== user?.id;
              return (
                <Link key={m.id} to={`/app/matches/${m.id}`} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:border-slate-600/60 dark:bg-slate-800 dark:hover:border-blue-700 block">
                  <p className="truncate text-sm font-semibold text-slate-800 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">{m.title || `Match #${m.id}`}</p>
                  {/* Teams & competition */}
                  {(m.team_1_name || m.team_2_name) && (
                    <p className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">
                      {[m.team_1_name, m.team_2_name].filter(Boolean).join(" vs ")}
                      {m.competition ? ` \u00B7 ${m.competition}` : ""}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[m.status] || STATUS_BADGE.uploaded}`}>
                      {m.status === "uploaded" ? "Awaiting Analysis" : m.status === "completed" ? "Completed" : m.status}
                    </span>
                    {isAssigned && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300">
                        Assigned
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    {new Date(m.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                  {m.status === "failed" && (
                    <button
                      onClick={(e) => { e.preventDefault(); handleRetry(m.id); }}
                      disabled={retryingId === m.id}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {retryingId === m.id ? <Loader2 size={12} className="animate-spin" /> : null}
                      Retry Analysis
                    </button>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, color, sub }) {
  const colors = {
    blue: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400",
    indigo: "bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400",
    amber: "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400",
    red: "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400",
    emerald: "bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400",
  };
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${colors[color] || colors.blue}`}>
      <Icon size={20} className="shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide opacity-80">{label}</p>
        <p className="text-lg font-bold">{value}</p>
        {sub && <div className="mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}
