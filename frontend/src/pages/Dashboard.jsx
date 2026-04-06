import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Link } from "react-router-dom";
import { listMatches, deleteMatch } from "../api/matches";
import { startAnalysis } from "../api/analysis";
import { getMySubscription } from "../api/organization";
import {
  Upload,
  Film,
  Eye,
  AlertTriangle,
  Clock,
  ArrowRight,
} from "lucide-react";
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer,
} from "recharts";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import {
  StatsOverview,
  MatchCard,
  EmptyState,
  DeleteConfirmModal,
} from "../components/dashboard";
import RefereeDashboard from "../components/dashboard/RefereeDashboard";
import CompetitionManagerDashboard from "../components/dashboard/CompetitionManagerDashboard";
import TeamManagerDashboard from "../components/dashboard/TeamManagerDashboard";
import AnalystDashboard from "../components/dashboard/AnalystDashboard";
import { ROLES } from "../config/roles";

const STATUS_COLORS = {
  uploaded: "#f59e0b",
  processing: "#3b82f6",
  completed: "#10b981",
  failed: "#ef4444",
};

const RECENT_LIMIT = 6;

export default function Dashboard() {
  const { user } = useAuth();
  const { hasPermission, isSystemOwner, roleName } = useAccess();

  /* Role-specific dashboards */
  if (roleName === ROLES.REFEREE && !isSystemOwner) {
    return (
      <>
        <Header title="Dashboard" />
        <PageContainer className="space-y-5">
          <RefereeDashboard />
        </PageContainer>
      </>
    );
  }

  if (roleName === ROLES.COMPETITION_MANAGER && !isSystemOwner) {
    return (
      <>
        <Header title="Dashboard" />
        <PageContainer className="space-y-5">
          <CompetitionManagerDashboard />
        </PageContainer>
      </>
    );
  }

  if (roleName === ROLES.TEAM_MANAGER && !isSystemOwner) {
    return (
      <>
        <Header title="Dashboard" />
        <PageContainer className="space-y-5">
          <TeamManagerDashboard />
        </PageContainer>
      </>
    );
  }

  if (roleName === ROLES.ANALYST && !isSystemOwner) {
    return (
      <>
        <Header title="Dashboard" />
        <PageContainer className="space-y-5">
          <AnalystDashboard />
        </PageContainer>
      </>
    );
  }

  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [usageInfo, setUsageInfo] = useState(null);
  const pollRef = useRef(null);

  const canWrite = hasPermission("matches.create");
  const canDeleteMatch = hasPermission("matches.delete");
  const isAdmin = isSystemOwner || ["org_admin", "system_owner"].includes(roleName);

  const fetchMatches = useCallback(() => {
    return listMatches()
      .then(({ data }) => setMatches(data.results || data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchMatches().finally(() => setLoading(false));
    getMySubscription()
      .then(({ data }) => setUsageInfo(data.usage_info))
      .catch(() => {});
  }, [fetchMatches]);

  useEffect(() => {
    const hasActive = matches.some((m) => m.status === "processing");
    if (hasActive) {
      pollRef.current = setInterval(fetchMatches, 5000);
    }
    return () => clearInterval(pollRef.current);
  }, [matches, fetchMatches]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMatch(deleteTarget.id);
      await fetchMatches();
    } catch {
      // match may already be gone
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleRetry = async (matchId) => {
    setRetryingId(matchId);
    try {
      await startAnalysis(matchId);
      await fetchMatches();
    } catch {
      // handled silently
    } finally {
      setRetryingId(null);
    }
  };

  /* ── Derived data ── */
  const counts = useMemo(() => ({
    total: matches.length,
    processing: matches.filter((m) => m.status === "processing").length,
    completed: matches.filter((m) => m.status === "completed").length,
    failed: matches.filter((m) => m.status === "failed").length,
    uploaded: matches.filter((m) => m.status === "uploaded").length,
  }), [matches]);

  const latestUploaded = useMemo(() =>
    [...matches].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0],
    [matches],
  );

  const recentMatches = useMemo(() =>
    [...matches]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, RECENT_LIMIT),
    [matches],
  );

  const needsAttention = counts.failed > 0 || counts.processing > 0;

  /* ── Chart data ── */
  const statusPieData = useMemo(() =>
    ["uploaded", "processing", "completed", "failed"]
      .map((s) => ({ name: s.charAt(0).toUpperCase() + s.slice(1), value: counts[s], color: STATUS_COLORS[s] }))
      .filter((d) => d.value > 0),
    [counts],
  );

  const uploadBarData = useMemo(() => {
    const buckets = {};
    matches.forEach((m) => {
      const d = new Date(m.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      buckets[d] = (buckets[d] || 0) + 1;
    });
    return Object.entries(buckets)
      .map(([date, count]) => ({ date, count }))
      .slice(-7);
  }, [matches]);

  return (
    <>
      <Header title="Dashboard" />
      <PageContainer className="space-y-5">

        {/* ══════════ Hero Section ══════════ */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="flex flex-col gap-5 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                {user?.organization_logo && (
                  <img
                    src={user.organization_logo}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-600"
                  />
                )}
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                    Welcome back, {user?.first_name || user?.username}
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {user?.organization_name
                      ? `${user.organization_name} — your organization workspace.`
                      : "Your organization workspace."}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                  {user?.org_role_display_name || user?.role_display_name || user?.role_name || user?.role}
                </span>
                {latestUploaded && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                    <Clock size={10} />
                    Last upload: {new Date(latestUploaded.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                )}
                {counts.total > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                    <Film size={10} />
                    {counts.total} match{counts.total !== 1 ? "es" : ""} in workspace
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <Link to="/app/matches" className="btn-secondary px-4 py-2 text-sm">
                <Eye size={15} /> View Matches
              </Link>
              {canWrite && (
                <Link to="/app/fixtures/create" className="btn-primary px-4 py-2 text-sm">
                  <Upload size={15} /> Create Fixture
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* ══════════ KPI Cards ══════════ */}
        {!loading && matches.length > 0 && (
          <StatsOverview matches={matches} />
        )}

        {/* ══════════ Free Plan Usage Info ══════════ */}
        {usageInfo && !usageInfo.is_premium && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-3 dark:border-blue-800 dark:bg-blue-900/20">
              <Upload size={18} className="text-blue-600 dark:text-blue-400 shrink-0" />
              <div>
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400 uppercase tracking-wide">Uploads This Month</p>
                <p className="text-lg font-bold text-blue-700 dark:text-blue-300">
                  {usageInfo.uploads_used || 0} / {usageInfo.upload_limit || 5}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
              <Clock size={18} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">Resets On</p>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {usageInfo.reset_date ? new Date(usageInfo.reset_date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ══════════ Needs Attention Banner ══════════ */}
        {!loading && needsAttention && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 dark:border-amber-700 dark:bg-amber-900/30">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span className="text-sm text-amber-800 font-medium dark:text-amber-200">
              {counts.failed > 0 && `${counts.failed} failed match${counts.failed !== 1 ? "es" : ""} need attention`}
              {counts.failed > 0 && counts.processing > 0 && " · "}
              {counts.processing > 0 && `${counts.processing} currently processing`}
            </span>
            {counts.failed > 0 && (
              <Link
                to="/matches?status=failed"
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700 transition"
              >
                Review failed <ArrowRight size={12} />
              </Link>
            )}
          </div>
        )}

        {/* ══════════ Charts Row ══════════ */}
        {!loading && matches.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Status Distribution */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-600/60 dark:bg-slate-800">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Match Status Distribution
              </h3>
              {statusPieData.length > 0 ? (
                <div className="flex items-center gap-4">
                  <ResponsiveContainer width={120} height={120}>
                    <PieChart>
                      <Pie
                        data={statusPieData}
                        dataKey="value"
                        cx="50%"
                        cy="50%"
                        innerRadius={32}
                        outerRadius={54}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {statusPieData.map((d, i) => (
                          <Cell key={i} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v, name) => [`${v} match${v !== 1 ? "es" : ""}`, name]}
                        contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex flex-col gap-1.5">
                    {statusPieData.map((d) => (
                      <div key={d.name} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                        {d.name} <span className="font-semibold text-slate-800 dark:text-slate-100">{d.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-400">No data yet</p>
              )}
            </div>

            {/* Upload Activity */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Upload Activity
              </h3>
              {uploadBarData.length > 0 ? (
                <ResponsiveContainer width="100%" height={120}>
                  <BarChart data={uploadBarData} barSize={18}>
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                    <YAxis hide allowDecimals={false} />
                    <Tooltip
                      formatter={(v) => [`${v} match${v !== 1 ? "es" : ""}`, "Uploads"]}
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
                    />
                    <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="py-6 text-center text-xs text-slate-400">No uploads yet</p>
              )}
            </div>
          </div>
        )}

        {/* ══════════ Recent Matches Section ══════════ */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Recent Matches</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {matches.length > RECENT_LIMIT
                  ? `Showing latest ${RECENT_LIMIT} of ${matches.length}`
                  : `${matches.length} match${matches.length !== 1 ? "es" : ""}`}
              </p>
            </div>
            {matches.length > RECENT_LIMIT && (
              <Link to="/app/matches" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700">
                View all <ArrowRight size={14} />
              </Link>
            )}
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
            </div>
          ) : matches.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-600/60 dark:bg-slate-800 max-w-2xl mx-auto">
              <EmptyState canUpload={canWrite} roleName={roleName} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {recentMatches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  canWrite={canWrite}
                  canDeleteMatch={canDeleteMatch}
                  currentUserId={user?.id}
                  isAdmin={isAdmin}
                  onDelete={setDeleteTarget}
                  onRetry={handleRetry}
                  retrying={retryingId === match.id}
                />
              ))}
            </div>
          )}
        </section>
      </PageContainer>

      {deleteTarget && (
        <DeleteConfirmModal
          matchTitle={deleteTarget.title}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          loading={deleting}
        />
      )}
    </>
  );
}
