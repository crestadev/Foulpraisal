import { useState, useEffect } from "react";
import { Building2, Users, CreditCard, Activity, AlertTriangle, Clock, Mail, CheckCircle2, Loader2 } from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
  BarChart, Bar,
} from "recharts";
import { getOwnerDashboard } from "../../api/organization";
import { PageContainer, SectionCard } from "../../components/ui";
import { formatDate } from "../../utils/format";

const PLAN_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#ef4444"];
const SUPPORT_COLORS = { OPEN: "#f59e0b", CLOSED: "#94a3b8" };
const SUPPORT_LABELS = { OPEN: "Open", CLOSED: "Closed" };

/* ── Category badge for recent activity ─────────────────────── */
const CATEGORY_CLS = {
  organization: "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300",
  user:         "bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-300",
  subscription: "bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300",
  payment:      "bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300",
  support:      "bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300",
  system:       "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400",
};

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

export default function OwnerDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await getOwnerDashboard();
        setStats(data);
      } catch (err) {
        setError(err.response?.data?.detail || "Failed to load dashboard data.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <PageContainer>
        <div className="flex justify-center py-20">
          <Loader2 size={28} className="animate-spin text-blue-500" />
        </div>
      </PageContainer>
    );
  }

  if (error) {
    return (
      <PageContainer>
        <div className="flex flex-col items-center py-20 text-center">
          <AlertTriangle size={36} className="mb-3 text-red-400" />
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </div>
      </PageContainer>
    );
  }

  const cards = [
    { label: "Organizations", value: stats?.total_organizations ?? 0, icon: Building2, color: "blue" },
    { label: "Total Users", value: stats?.total_users ?? 0, icon: Users, color: "green" },
    { label: "Active Subscriptions", value: stats?.active_subscriptions ?? 0, icon: CreditCard, color: "purple" },
    { label: "Premium Orgs", value: stats?.premium_organizations ?? 0, icon: Activity, color: "amber" },
    { label: "Support Threads", value: stats?.total_support_threads ?? 0, icon: Mail, color: "rose" },
  ];

  const colors = { blue: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300", green: "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-300", purple: "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300", amber: "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300", rose: "bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300" };

  return (
    <PageContainer className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Owner Portal</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
            <div className="flex items-center gap-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${colors[c.color]}`}>
                <c.icon size={20} />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">{c.value}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{c.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Mini Charts Row ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Org Growth (Area) */}
        <SectionCard title="Org Growth (6 mo)">
          {stats?.monthly_org_growth?.length > 0 ? (
            <ResponsiveContainer width="100%" height={160}>
              <AreaChart data={stats.monthly_org_growth} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="ogFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
                  labelStyle={{ fontWeight: 600 }}
                />
                <Area type="monotone" dataKey="count" name="New Orgs" stroke="#3b82f6" fill="url(#ogFill)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">No data yet</p>
          )}
        </SectionCard>

        {/* Plan Distribution (Donut) */}
        <SectionCard title="Plan Distribution">
          {stats?.plans_summary?.length > 0 ? (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width={130} height={130}>
                <PieChart>
                  <Pie
                    data={stats.plans_summary}
                    dataKey="org_count"
                    nameKey="display_name"
                    cx="50%"
                    cy="50%"
                    innerRadius={36}
                    outerRadius={58}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {stats.plans_summary.map((_, i) => (
                      <Cell key={i} fill={PLAN_COLORS[i % PLAN_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
                    formatter={(v, name) => [`${v} orgs`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5">
                {stats.plans_summary.map((p, i) => (
                  <div key={p.name} className="flex items-center gap-2 text-xs">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: PLAN_COLORS[i % PLAN_COLORS.length] }} />
                    <span className="text-slate-600 dark:text-slate-300">{p.display_name || p.name}</span>
                    <span className="font-semibold text-slate-800 dark:text-white">{p.org_count}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">No plans yet</p>
          )}
        </SectionCard>

        {/* Support Load (Bar) */}
        <SectionCard title="Support Load">
          {stats?.support_status_breakdown?.length > 0 ? (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart
                data={stats.support_status_breakdown.map((s) => ({
                  ...s,
                  label: SUPPORT_LABELS[s.status] || s.status,
                  fill: SUPPORT_COLORS[s.status] || "#94a3b8",
                }))}
                margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
              >
                <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
                  labelStyle={{ fontWeight: 600 }}
                />
                <Bar dataKey="count" name="Threads" radius={[4, 4, 0, 0]}>
                  {stats.support_status_breakdown.map((s, i) => (
                    <Cell key={i} fill={SUPPORT_COLORS[s.status] || "#94a3b8"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">No threads yet</p>
          )}
        </SectionCard>
      </div>

      {/* Alerts */}
      {(stats?.suspended_organizations > 0 || stats?.orgs_without_subscription > 0 || stats?.open_support_threads > 0) ? (
        <SectionCard title="Alerts">
          <div className="space-y-2">
            {stats.suspended_organizations > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{stats.suspended_organizations} suspended organization{stats.suspended_organizations > 1 ? "s" : ""}</span>
              </div>
            )}
            {stats.orgs_without_subscription > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{stats.orgs_without_subscription} organization{stats.orgs_without_subscription > 1 ? "s" : ""} without a subscription</span>
              </div>
            )}
            {stats.open_support_threads > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
                <Mail size={16} className="shrink-0" />
                <span>{stats.open_support_threads} unresolved support thread{stats.open_support_threads > 1 ? "s" : ""}</span>
              </div>
            )}
          </div>
        </SectionCard>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
          <CheckCircle2 size={16} className="shrink-0" />
          No unresolved alerts — everything looks good.
        </div>
      )}

      {stats?.recent_organizations?.length > 0 && (
        <SectionCard title="Recent Organizations">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="pb-3 font-medium">Name</th>
                  <th className="pb-3 font-medium">Members</th>
                  <th className="pb-3 font-medium">Plan</th>
                  <th className="pb-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {stats.recent_organizations.map((org) => (
                  <tr key={org.id} className="hover:bg-slate-50 dark:hover:bg-slate-700">
                    <td className="py-3 font-medium text-slate-900 dark:text-white">{org.name}</td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{org.member_count}</td>
                    <td className="py-3">
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                        {org.plan_name || "Free"}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-slate-500 dark:text-slate-400">{formatDate(org.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {stats?.recent_activity?.length > 0 && (
        <SectionCard title="Recent Activity">
          <div className="space-y-2">
            {stats.recent_activity.map((a) => (
              <div key={a.id} className="flex items-start gap-3 rounded-lg border border-slate-100 px-3 py-2.5 dark:border-slate-700">
                <Clock size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {a.action_label || a.action}
                    </span>
                    {a.action_category && (
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${CATEGORY_CLS[a.action_category] || CATEGORY_CLS.system}`}>
                        {(a.action_category || "system").charAt(0).toUpperCase() + (a.action_category || "system").slice(1)}
                      </span>
                    )}
                  </div>
                  {a.action_label && a.action_label !== a.action && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">{a.action}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    {a.actor} &middot; {formatDate(a.created_at)} {formatTime(a.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </PageContainer>
  );
}
