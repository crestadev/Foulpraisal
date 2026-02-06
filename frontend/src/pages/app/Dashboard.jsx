import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  UserCheck,
  Calendar,
  AlertCircle,
  PlayCircle,
  Upload,
  BarChart3,
  UserPlus,
  ChevronRight,
} from "lucide-react";
import Topbar from "../../components/Topbar";
import { getDashboard } from "../../api/dashboard";

/* ───────────────────────────────────────────────────────────────────────────
   KPI Card Component
─────────────────────────────────────────────────────────────────────────── */
function KPICard({ icon: Icon, label, value, accent = false }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
      <div className="flex items-center gap-3">
        <div
          className={`rounded-lg p-2.5 ${
            accent ? "bg-[#FF6A2B]/10 text-[#FF6A2B]" : "bg-[#0A4C8A]/10 text-[#0A4C8A]"
          }`}
        >
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <div className="text-sm text-gray-500 font-medium">{label}</div>
          <div className="text-2xl font-bold text-gray-900">{value ?? "—"}</div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   Action Card Component
─────────────────────────────────────────────────────────────────────────── */
function ActionCard({ icon: Icon, title, description, to, accent = false }) {
  return (
    <Link
      to={to}
      className="group rounded-xl bg-white p-5 shadow-sm border border-gray-100 hover:shadow-md hover:border-[#0A4C8A]/20 transition-all"
    >
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`rounded-lg p-2.5 ${
              accent ? "bg-[#FF6A2B]/10 text-[#FF6A2B]" : "bg-[#0A4C8A]/10 text-[#0A4C8A]"
            }`}
          >
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <div className="font-semibold text-gray-900 group-hover:text-[#0A4C8A]">
              {title}
            </div>
            <div className="text-sm text-gray-500 mt-0.5">{description}</div>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-[#0A4C8A] transition-colors" />
      </div>
    </Link>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   Subscription Badge
─────────────────────────────────────────────────────────────────────────── */
function SubscriptionBadge({ plan }) {
  const isPremium = plan === "PREMIUM";
  return (
    <span
      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
        isPremium
          ? "bg-[#FF6A2B]/10 text-[#FF6A2B]"
          : "bg-gray-100 text-gray-600"
      }`}
    >
      {plan}
    </span>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   Role Badge
─────────────────────────────────────────────────────────────────────────── */
function RoleBadge({ role }) {
  const roleLabels = {
    ORG_ADMIN: "Admin",
    MANAGER: "Manager",
    COACH: "Coach",
    REFEREE: "Referee",
    ANALYST: "Analyst",
  };
  return (
    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#0A4C8A]/10 text-[#0A4C8A]">
      {roleLabels[role] || role}
    </span>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   Quick Link Button
─────────────────────────────────────────────────────────────────────────── */
function QuickLink({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-[#0A4C8A]/30 hover:text-[#0A4C8A] transition-all"
    >
      {children}
      <ChevronRight className="w-4 h-4" />
    </Link>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   Empty State
─────────────────────────────────────────────────────────────────────────── */
function EmptyState({ title, description, action }) {
  return (
    <div className="rounded-xl bg-white p-8 shadow-sm border border-gray-100 text-center">
      <div className="text-gray-400 mb-3">
        <Calendar className="w-12 h-12 mx-auto" />
      </div>
      <div className="font-semibold text-gray-900">{title}</div>
      <div className="text-sm text-gray-500 mt-1 mb-4">{description}</div>
      {action}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN DASHBOARD COMPONENT
═══════════════════════════════════════════════════════════════════════════ */

/** Role-based access helper - returns true if current role is in allowedRoles */
function can(role, allowedRoles) {
  return allowedRoles.includes(role);
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getDashboard()
      .then((res) => {
        setData(res);
        setErr("");
      })
      .catch((e) => {
        console.error(e);
        setErr(e?.response?.data?.detail || "Failed to load dashboard");
      })
      .finally(() => setLoading(false));
  }, []);

  const role = data?.role;

  return (
    <div className="min-h-screen bg-gray-50">
      <Topbar title="Dashboard" />

      <div className="p-6 lg:p-8 max-w-7xl mx-auto">
        {/* Error State */}
        {err && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 mb-6">
            {err}
          </div>
        )}

        {/* Loading State */}
        {loading && !err && (
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-500">Loading dashboard...</div>
          </div>
        )}

        {/* Dashboard Content */}
        {!loading && data && (
          <>
            {/* Header */}
            <div className="mb-8">
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <h1 className="text-2xl font-bold text-gray-900">
                  {data.organisation}
                </h1>
                <SubscriptionBadge plan={data.subscription_plan} />
                <RoleBadge role={data.role} />
              </div>
              <p className="text-gray-500">
                Welcome back! Here's your overview.
              </p>
            </div>

            {/* ─────────────────────────────────────────────────────────────
               ORG_ADMIN Dashboard
            ───────────────────────────────────────────────────────────── */}
            {role === "ORG_ADMIN" && (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                  {"total_teams" in data && (
                    <KPICard icon={Users} label="Total Teams" value={data.total_teams} />
                  )}
                  {"total_players" in data && (
                    <KPICard icon={UserCheck} label="Total Players" value={data.total_players} />
                  )}
                  {"total_matches" in data && (
                    <KPICard icon={Calendar} label="Total Matches" value={data.total_matches} />
                  )}
                  {"open_incidents" in data && (
                    <KPICard
                      icon={AlertCircle}
                      label="Open Incidents"
                      value={data.open_incidents}
                      accent={data.open_incidents > 0}
                    />
                  )}
                </div>

                {/* Quick Actions */}
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  <ActionCard
                    icon={Calendar}
                    title="Create Match"
                    description="Schedule a new match"
                    to="/app/matches/create"
                  />
                  <ActionCard
                    icon={Upload}
                    title="Upload Mode"
                    description="Upload and review footage"
                    to="/app/upload"
                    accent
                  />
                  <ActionCard
                    icon={UserPlus}
                    title="Invite Users"
                    description="Add team members"
                    to="/app/admin/invites"
                  />
                  <ActionCard
                    icon={PlayCircle}
                    title="Live Mode"
                    description="Review live matches"
                    to="/app/live"
                  />
                  <ActionCard
                    icon={AlertCircle}
                    title="Incidents Inbox"
                    description="Review all incidents"
                    to="/app/incidents"
                  />
                  <ActionCard
                    icon={BarChart3}
                    title="Analytics"
                    description="View match analytics"
                    to="/app/analytics"
                  />
                </div>

                {/* Empty state for no matches */}
                {data.total_matches === 0 && (
                  <EmptyState
                    title="No matches yet"
                    description="Create your first match to get started"
                    action={
                      <Link
                        to="/app/matches/create"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#0A4C8A] text-white rounded-lg text-sm font-medium hover:bg-[#083a6a] transition-colors"
                      >
                        <Calendar className="w-4 h-4" />
                        Create Match
                      </Link>
                    }
                  />
                )}
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
               MANAGER Dashboard
            ───────────────────────────────────────────────────────────── */}
            {role === "MANAGER" && (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                  {"my_teams" in data && (
                    <KPICard icon={Users} label="My Teams" value={data.my_teams} />
                  )}
                  {"my_players" in data && (
                    <KPICard icon={UserCheck} label="My Players" value={data.my_players} />
                  )}
                  {"my_matches" in data && (
                    <KPICard icon={Calendar} label="Matches" value={data.my_matches} />
                  )}
                  {"open_incidents" in data && (
                    <KPICard
                      icon={AlertCircle}
                      label="Open Incidents"
                      value={data.open_incidents}
                      accent={data.open_incidents > 0}
                    />
                  )}
                </div>

                {/* Quick Actions */}
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  <ActionCard
                    icon={Calendar}
                    title="Create Match"
                    description="Schedule a new match"
                    to="/app/matches/create"
                  />
                  <ActionCard
                    icon={Upload}
                    title="Upload Mode"
                    description="Upload and review footage"
                    to="/app/upload"
                    accent
                  />
                  <ActionCard
                    icon={Users}
                    title="Manage Teams"
                    description="View and edit teams"
                    to="/app/teams"
                  />
                </div>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
               REFEREE Dashboard
            ───────────────────────────────────────────────────────────── */}
            {role === "REFEREE" && (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  {"total_matches" in data && (
                    <KPICard icon={Calendar} label="Total Matches" value={data.total_matches} />
                  )}
                  {"open_incidents" in data && (
                    <KPICard
                      icon={AlertCircle}
                      label="Open Incidents"
                      value={data.open_incidents}
                      accent={data.open_incidents > 0}
                    />
                  )}
                </div>

                {/* Quick Start Card */}
                <div className="rounded-xl bg-gradient-to-br from-[#0A4C8A] to-[#083a6a] p-6 text-white mb-6 shadow-lg">
                  <div className="flex items-center gap-3 mb-3">
                    <PlayCircle className="w-8 h-8" />
                    <div>
                      <h3 className="text-lg font-bold">Live Match Mode</h3>
                      <p className="text-white/70 text-sm">Start reviewing a live match stream</p>
                    </div>
                  </div>
                  <Link
                    to="/app/live"
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-[#0A4C8A] rounded-lg text-sm font-semibold hover:bg-gray-100 transition-colors mt-2"
                  >
                    <PlayCircle className="w-4 h-4" />
                    Go Live
                  </Link>
                </div>

                {/* Quick Actions */}
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  <ActionCard
                    icon={AlertCircle}
                    title="Incidents Inbox"
                    description="Review all incidents"
                    to="/app/incidents"
                    accent
                  />
                  <ActionCard
                    icon={Calendar}
                    title="Matches"
                    description="View all matches"
                    to="/app/matches"
                  />
                </div>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
               ANALYST Dashboard
            ───────────────────────────────────────────────────────────── */}
            {role === "ANALYST" && (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                  {"total_matches" in data && (
                    <KPICard icon={Calendar} label="Total Matches" value={data.total_matches} />
                  )}
                  {"total_players" in data && (
                    <KPICard icon={UserCheck} label="Total Players" value={data.total_players} />
                  )}
                  {"open_incidents" in data && (
                    <KPICard
                      icon={AlertCircle}
                      label="Open Incidents"
                      value={data.open_incidents}
                      accent={data.open_incidents > 0}
                    />
                  )}
                </div>

                {/* Quick Actions */}
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  <ActionCard
                    icon={AlertCircle}
                    title="Incidents Inbox"
                    description="Review all incidents"
                    to="/app/incidents"
                    accent
                  />
                  <ActionCard
                    icon={BarChart3}
                    title="Analytics"
                    description="View match analytics"
                    to="/app/analytics"
                  />
                  <ActionCard
                    icon={Upload}
                    title="Upload Mode"
                    description="Upload and review footage"
                    to="/app/upload"
                  />
                </div>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
               COACH Dashboard
            ───────────────────────────────────────────────────────────── */}
            {role === "COACH" && (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  {"total_matches" in data && (
                    <KPICard icon={Calendar} label="Total Matches" value={data.total_matches} />
                  )}
                  {"total_players" in data && (
                    <KPICard icon={UserCheck} label="Total Players" value={data.total_players} />
                  )}
                </div>

                {/* Quick Actions */}
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                  <ActionCard
                    icon={Calendar}
                    title="Matches"
                    description="View all matches"
                    to="/app/matches"
                  />
                </div>
              </>
            )}

            {/* ─────────────────────────────────────────────────────────────
               Quick Links Footer (role-based, strictly invisible if not allowed)
            ───────────────────────────────────────────────────────────── */}
            <div className="border-t pt-6 mt-8">
              <h3 className="text-sm font-medium text-gray-500 mb-3">Quick Links</h3>
              <div className="flex flex-wrap gap-3">
                <QuickLink to="/app/matches">
                  <Calendar className="w-4 h-4" />
                  Matches
                </QuickLink>
                {can(role, ["ORG_ADMIN", "MANAGER"]) && (
                  <QuickLink to="/app/teams">
                    <Users className="w-4 h-4" />
                    Teams
                  </QuickLink>
                )}
                {can(role, ["ORG_ADMIN", "REFEREE", "ANALYST"]) && (
                  <QuickLink to="/app/incidents">
                    <AlertCircle className="w-4 h-4" />
                    Incidents
                  </QuickLink>
                )}
                {can(role, ["ORG_ADMIN", "MANAGER", "ANALYST"]) && (
                  <QuickLink to="/app/upload">
                    <Upload className="w-4 h-4" />
                    Upload Mode
                  </QuickLink>
                )}
                {can(role, ["ORG_ADMIN", "REFEREE"]) && (
                  <QuickLink to="/app/live">
                    <PlayCircle className="w-4 h-4" />
                    Live Mode
                  </QuickLink>
                )}
                {can(role, ["ORG_ADMIN", "ANALYST"]) && (
                  <QuickLink to="/app/analytics">
                    <BarChart3 className="w-4 h-4" />
                    Analytics
                  </QuickLink>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
