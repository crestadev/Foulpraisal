/**
 * Competition Manager Dashboard — operational stats, workflow pipeline, and recent fixtures.
 */
import { useEffect, useState, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { listMatches } from "../../api/matches";
import {
  Trophy, ArrowRight, Film,
  BarChart3, CalendarPlus, Shield, Loader2,
} from "lucide-react";
import useAuth from "../../hooks/useAuth";

const WORKFLOW_COLORS = {
  draft: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  scheduled: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  live: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  review: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  finalized: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  published: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  cancelled: "bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300",
};

export default function CompetitionManagerDashboard() {
  const { user } = useAuth();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchMatches = useCallback(() => {
    return listMatches()
      .then(({ data }) => setMatches(data.results || data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchMatches().finally(() => setLoading(false));
  }, [fetchMatches]);

  const byWorkflow = useMemo(() => {
    const groups = { draft: [], scheduled: [], live: [], review: [], finalized: [], published: [], cancelled: [] };
    matches.forEach((m) => {
      const wf = m.workflow_state || "draft";
      if (groups[wf]) groups[wf].push(m);
    });
    return groups;
  }, [matches]);

  const stats = useMemo(() => {
    let needsOfficial = 0;
    let needsAnalyst = 0;
    matches.forEach((m) => {
      // Don't count cancelled fixtures in "needs" stats
      if (m.workflow_state === "cancelled") return;
      if ((m.assigned_official_count ?? 0) === 0 && m.planned_source === "live") needsOfficial++;
      if ((m.assigned_analyst_count ?? 0) === 0 && m.planned_source === "upload") needsAnalyst++;
    });
    return {
      total: matches.length,
      needsOfficial,
      needsAnalyst,
    };
  }, [matches]);

  const recentMatches = useMemo(() =>
    [...matches].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 8),
    [matches],
  );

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
                  {user?.organization_name ? `${user.organization_name} — ` : ""}Fixture management and assignments.
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-900/30 dark:text-orange-300">
                <Trophy size={10} className="mr-1" /> Competition Manager
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <Link to="/app/fixtures/create" className="btn-primary px-4 py-2 text-sm"><CalendarPlus size={15} /> Create Fixture</Link>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 size={28} className="animate-spin text-blue-600" />
        </div>
      ) : (
      <>

      {/* Stat Cards — actionable metrics only (pipeline shows workflow counts) */}
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={Film} label="Total Fixtures" value={stats.total} color="slate" />
        <StatCard icon={Shield} label="Needs Official" value={stats.needsOfficial} color={stats.needsOfficial > 0 ? "red" : "slate"} />
        <StatCard icon={BarChart3} label="Needs Analyst" value={stats.needsAnalyst} color={stats.needsAnalyst > 0 ? "amber" : "slate"} />
      </div>

      {/* Workflow Pipeline */}
      {matches.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-slate-800 dark:text-white">Workflow Pipeline</h2>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(byWorkflow).map(([state, items]) => (
              <div key={state} className={`rounded-xl border border-current/10 px-4 py-3 ${WORKFLOW_COLORS[state]}`}>
                <p className="text-xs font-medium uppercase tracking-wide opacity-80">{state}</p>
                <p className="text-2xl font-bold">{items.length}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Fixtures */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Recent Fixtures</h2>
          <Link to="/app/matches" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
            View all <ArrowRight size={14} />
          </Link>
        </div>
        {recentMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-600/60 dark:bg-slate-800 max-w-md mx-auto">
            <div className="flex flex-col items-center gap-3 py-14 px-6 text-center">
              <Film size={32} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No fixtures yet</p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Create your first fixture to start managing matches.
              </p>
              <Link to="/app/fixtures/create" className="btn-primary px-4 py-1.5 text-xs mt-1">
                <CalendarPlus size={14} /> Create Fixture
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {recentMatches.map((m) => (
              <Link key={m.id} to={`/app/matches/${m.id}`} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-slate-600/60 dark:bg-slate-800">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">{m.title || `Match #${m.id}`}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${WORKFLOW_COLORS[m.workflow_state || "draft"]}`}>
                    {m.workflow_state || "draft"}
                  </span>
                  {m.planned_source && m.planned_source !== "undecided" && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                      {m.planned_source === "live" ? "Live" : "Upload"}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-3 text-[10px] text-slate-400">
                  <span className="flex items-center gap-0.5">
                    <Shield size={9} /> {m.assigned_official_count ?? 0}
                  </span>
                  <span className="flex items-center gap-0.5">
                    <BarChart3 size={9} /> {m.assigned_analyst_count ?? 0}
                  </span>
                  <span>{new Date(m.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      </>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }) {
  const colorMap = {
    slate: "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400",
    blue: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400",
    red: "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400",
    amber: "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400",
    emerald: "bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400",
  };
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${colorMap[color] || colorMap.slate}`}>
      <Icon size={20} className="shrink-0" />
      <div>
        <p className="text-xs font-medium uppercase tracking-wide opacity-80">{label}</p>
        <p className="text-lg font-bold">{value}</p>
      </div>
    </div>
  );
}
