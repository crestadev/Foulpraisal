import { useState, useEffect } from "react";
import {
  Building2, Users, CreditCard, Activity, MessageSquare, Loader2,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend,
} from "recharts";
import { getOwnerAnalytics } from "../../api/organization";
import { PageContainer, SectionCard } from "../../components/ui";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];
const STATUS_COLORS = { active: "#10b981", inactive: "#94a3b8", expired: "#f97316" };
const MATCH_STATUS_COLORS = { uploaded: "#f59e0b", processing: "#3b82f6", completed: "#10b981", failed: "#ef4444" };

function StatCard({ label, value, sub, icon: Icon, color }) {
  const colors = {
    blue: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300",
    green: "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-300",
    purple: "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300",
    amber: "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300",
  };
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
      <div className="flex items-center gap-3">
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${colors[color]}`}>
          <Icon size={20} />
        </div>
        <div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
          {sub && <p className="text-[10px] text-slate-400 dark:text-slate-500">{sub}</p>}
        </div>
      </div>
    </div>
  );
}

function EmptyChart({ message }) {
  return <p className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">{message}</p>;
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-600 dark:bg-slate-800">
      <p className="font-semibold text-slate-700 dark:text-slate-200">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }} className="mt-0.5">
          {p.name}: <span className="font-bold">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

export default function OwnerAnalytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await getOwnerAnalytics();
        setData(res.data);
      } catch {
        /* endpoint may not exist yet */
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

  if (!data) {
    return (
      <PageContainer>
        <p className="py-20 text-center text-slate-400">Unable to load analytics data.</p>
      </PageContainer>
    );
  }

  const { organizations: org, users: usr, subscriptions: sub, matches: mat, support: sup } = data;

  // Prepare combined growth data for the line chart
  const growthMonths = [...new Set([
    ...(org.growth || []).map((g) => g.month),
    ...(usr.growth || []).map((g) => g.month),
    ...(mat.growth || []).map((g) => g.month),
  ])].sort();
  const combinedGrowth = growthMonths.map((month) => ({
    month,
    organizations: org.growth?.find((g) => g.month === month)?.count || 0,
    users: usr.growth?.find((g) => g.month === month)?.count || 0,
    matches: mat.growth?.find((g) => g.month === month)?.count || 0,
  }));

  // Plan distribution pie data
  const planPie = (sub.by_plan || []).map((p, i) => ({
    name: p.plan, value: p.org_count, color: COLORS[i % COLORS.length],
  })).filter((d) => d.value > 0);

  // Subscription status pie data
  const subStatusPie = (sub.by_status || []).map((s) => ({
    name: s.status.charAt(0).toUpperCase() + s.status.slice(1),
    value: s.count,
    color: STATUS_COLORS[s.status] || "#94a3b8",
  })).filter((d) => d.value > 0);

  // Match status pie data
  const matchStatusPie = (mat.by_status || []).map((s) => ({
    name: s.status.charAt(0).toUpperCase() + s.status.slice(1),
    value: s.count,
    color: MATCH_STATUS_COLORS[s.status] || "#94a3b8",
  })).filter((d) => d.value > 0);

  // Top orgs by members bar data
  const topOrgs = (usr.top_orgs_by_members || []).slice(0, 8);

  // Support by status bar data
  const supportBars = (sup.by_status || []).map((s) => ({
    name: s.status.charAt(0).toUpperCase() + s.status.slice(1),
    count: s.count,
  }));

  return (
    <PageContainer className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Analytics</h1>

      {/* ── Summary cards ───────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Organizations" value={org.total} sub={`${org.active} active · ${org.suspended} suspended`} icon={Building2} color="blue" />
        <StatCard label="Users" value={usr.total} sub={`${usr.active} active · ${usr.inactive} inactive`} icon={Users} color="green" />
        <StatCard label="Subscriptions" value={sub.total} sub={sub.orgs_without_subscription > 0 ? `${sub.orgs_without_subscription} org(s) unlinked` : "All orgs linked"} icon={CreditCard} color="purple" />
        <StatCard label="Matches" value={mat.total} icon={Activity} color="amber" />
      </div>

      {/* ── Growth Trends (combined line chart) ────────────────── */}
      <SectionCard title="Growth Trends">
        {combinedGrowth.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={combinedGrowth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="#94a3b8" />
              <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="organizations" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} name="Organizations" />
              <Line type="monotone" dataKey="users" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} name="Users" />
              <Line type="monotone" dataKey="matches" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} name="Matches" />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <EmptyChart message="No growth data available yet." />
        )}
      </SectionCard>

      {/* ── Plan Distribution + Subscription Status (pies) ──── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Plan Distribution">
          {planPie.length > 0 ? (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width={160} height={160}>
                <PieChart>
                  <Pie data={planPie} dataKey="value" cx="50%" cy="50%" innerRadius={40} outerRadius={72} paddingAngle={2} stroke="none">
                    {planPie.map((d, i) => <Cell key={i} fill={d.color} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5">
                {planPie.map((d, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    <span className="text-slate-600 dark:text-slate-300">{d.name}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyChart message="No plan data available." />
          )}
        </SectionCard>

        <SectionCard title="Subscription Status">
          {subStatusPie.length > 0 ? (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width={160} height={160}>
                <PieChart>
                  <Pie data={subStatusPie} dataKey="value" cx="50%" cy="50%" innerRadius={40} outerRadius={72} paddingAngle={2} stroke="none">
                    {subStatusPie.map((d, i) => <Cell key={i} fill={d.color} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5">
                {subStatusPie.map((d, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    <span className="text-slate-600 dark:text-slate-300">{d.name}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyChart message="No subscription data available." />
          )}
        </SectionCard>
      </div>

      {/* ── Top Orgs by Members + Match Status ─────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Top Organizations by Members">
          {topOrgs.length > 0 ? (
            <ResponsiveContainer width="100%" height={Math.max(200, topOrgs.length * 36)}>
              <BarChart data={topOrgs} layout="vertical" margin={{ left: 10, right: 20 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} stroke="#94a3b8" allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" width={100} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="member_count" fill="#3b82f6" radius={[0, 4, 4, 0]} name="Members" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="No organization data available." />
          )}
        </SectionCard>

        <SectionCard title="Match Status">
          {matchStatusPie.length > 0 ? (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width={160} height={160}>
                <PieChart>
                  <Pie data={matchStatusPie} dataKey="value" cx="50%" cy="50%" innerRadius={40} outerRadius={72} paddingAngle={2} stroke="none">
                    {matchStatusPie.map((d, i) => <Cell key={i} fill={d.color} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5">
                {matchStatusPie.map((d, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    <span className="text-slate-600 dark:text-slate-300">{d.name}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyChart message="No match data available." />
          )}
        </SectionCard>
      </div>

      {/* ── Support analytics ──────────────────────────────────── */}
      <SectionCard title="Support Requests">
        {supportBars.length > 0 ? (
          <div className="flex items-center gap-6">
            <div className="flex-1">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={supportBars}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" allowDecimals={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="Requests" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <MessageSquare size={14} />
                <span>Total</span>
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{sup.total_requests}</p>
            </div>
          </div>
        ) : (
          <EmptyChart message="No support data available." />
        )}
      </SectionCard>
    </PageContainer>
  );
}
