import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, Upload, LogOut, Shield, Users, Eye, Film, Settings,
  UsersRound, Mail, UserPlus, CreditCard, Crown, Building2, ShieldCheck,
  Radio, MonitorPlay,
} from "lucide-react";
import useAuth from "../../hooks/useAuth";
import useAccess from "../../hooks/useAccess";
import ThemeToggle from "../ui/ThemeToggle";
import AppLogo from "../ui/AppLogo";

/* Organisation-role badge config (no system_owner here — owner has its own layout). */
const ORG_ROLE_LABELS = {
  org_admin: "Organization Admin",
  team_manager: "Team Manager",
  referee: "Match Official",
  analyst: "Analyst",
  admin: "Administrator",
};

const ORG_ROLE_COLORS = {
  org_admin: "bg-purple-500/20 text-purple-300",
  team_manager: "bg-teal-500/20 text-teal-300",
  referee: "bg-emerald-500/20 text-emerald-300",
  analyst: "bg-blue-500/20 text-blue-300",
  admin: "bg-purple-500/20 text-purple-300",
};

const ORG_ROLE_ICONS = {
  org_admin: Shield,
  team_manager: UsersRound,
  referee: Eye,
  analyst: Users,
  admin: Shield,
};

/** Organization-scoped navigation items — workspace section. */
const orgWorkspaceItems = [
  { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
  { to: "/app/matches", label: "Matches", icon: Film, permission: "matches.view", hideRoles: ["referee", "team_manager"] },
  { to: "/app/upload", label: "Upload / Analyze", icon: Upload, permission: "matches.create", hideRoles: ["analyst", "referee", "team_manager"] },
  { to: "/app/live-mode", label: "Live Mode", icon: Radio, roles: ["org_admin", "referee"] },
  { to: "/app/watch-live", label: "Watch Live", icon: MonitorPlay },
  { to: "/app/teams", label: "Teams", icon: UsersRound, permission: "teams.view" },
  { to: "/app/contact", label: "Contact Us", icon: Mail },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

/** Organization admin-only items. */
const orgAdminItems = [
  { to: "/app/members", label: "Members", icon: UserPlus, permission: "members.view", feature: "member_management" },
  { to: "/app/support-inbox", label: "Support Inbox", icon: Mail, permission: "members.view" },
  { to: "/app/subscription", label: "Subscription", icon: CreditCard, permission: "subscription.view", roles: ["org_admin"] },
];

function NavItem({ to, label, icon: Icon }) {
  return (
    <NavLink
      key={to}
      to={to}
      end={to === "/owner"}
      className={({ isActive }) =>
        `flex items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition lg:justify-start lg:px-3.5 ${
          isActive
            ? "bg-blue-600 text-white shadow-lg shadow-blue-900/30"
            : "text-slate-300 hover:bg-slate-800 hover:text-white"
        }`
      }
    >
      <Icon size={18} />
      <span className="hidden lg:inline">{label}</span>
    </NavLink>
  );
}

export default function Sidebar() {
  const { logout, user } = useAuth();
  const { hasPermission, hasPlanFeature, isSystemOwner } = useAccess();
  const navigate = useNavigate();

  // For org context, use the dedicated org_role fields from /me/ payload
  const orgRoleName = user?.org_role_name || user?.role || "analyst";
  const orgRoleDisplay = user?.org_role_display_name;

  const RoleIcon = ORG_ROLE_ICONS[orgRoleName] || Users;
  const roleLabel = orgRoleDisplay || ORG_ROLE_LABELS[orgRoleName] || orgRoleName;
  const roleColor = ORG_ROLE_COLORS[orgRoleName] || ORG_ROLE_COLORS.analyst;

  const restricted = user?.organization_access_status === "restricted";

  // Paths blocked when the org is restricted (unverified)
  const restrictedPaths = ["/app/upload", "/app/members", "/app/subscription", "/app/live-mode"];

  const visibleWorkspaceItems = orgWorkspaceItems.filter((item) => {
    if (item.permission && !hasPermission(item.permission)) return false;
    if (item.feature && !hasPlanFeature(item.feature)) return false;
    if (item.role && orgRoleName !== item.role && !isSystemOwner) return false;
    if (item.roles && !item.roles.includes(orgRoleName) && !isSystemOwner) return false;
    if (item.hideRoles && item.hideRoles.includes(orgRoleName) && !isSystemOwner) return false;
    if (restricted && restrictedPaths.includes(item.to)) return false;
    return true;
  });

  const visibleAdminItems = orgAdminItems.filter((item) => {
    if (item.permission && !hasPermission(item.permission)) return false;
    if (item.feature && !hasPlanFeature(item.feature)) return false;
    if (item.role && orgRoleName !== item.role && !isSystemOwner) return false;
    if (item.roles && !item.roles.includes(orgRoleName) && !isSystemOwner) return false;
    if (restricted && restrictedPaths.includes(item.to)) return false;
    return true;
  });

  return (
    <aside className="flex h-screen w-20 shrink-0 flex-col border-r border-slate-800/70 bg-slate-900 text-slate-100 sm:w-24 lg:w-72">
      {/* Brand */}
      <div className="flex items-center justify-center border-b border-slate-800 px-3 py-4 lg:justify-start lg:px-5 lg:py-5">
        <span className="lg:hidden">
          <AppLogo variant="sidebar" iconOnly className="text-white" />
        </span>
        <span className="hidden lg:inline-flex">
          <AppLogo variant="sidebar" className="text-white" />
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-4 lg:px-4">
        {/* Verification needed banner */}
        {restricted && (
          <NavLink
            to="/app/verification"
            className={({ isActive }) =>
              `flex items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition lg:justify-start lg:px-3.5 mb-1 ${
                isActive
                  ? "bg-amber-600 text-white shadow-lg shadow-amber-900/30"
                  : "bg-amber-900/30 text-amber-400 hover:bg-amber-800/40"
              }`
            }
          >
            <ShieldCheck size={18} />
            <span className="hidden lg:inline">Verify Org</span>
          </NavLink>
        )}

        {visibleWorkspaceItems.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}

        {/* Admin Controls section */}
        {visibleAdminItems.length > 0 && (
          <>
            <div className="my-3 border-t border-slate-700/60" />
            <p className="mb-1 hidden px-3.5 text-[10px] font-bold uppercase tracking-widest text-slate-500 lg:block">
              Admin Controls
            </p>
            {visibleAdminItems.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </>
        )}

        {/* Link to owner portal if system owner */}
        {isSystemOwner && (
          <>
            <div className="my-3 border-t border-slate-700/60" />
            <button
              onClick={() => navigate("/owner")}
              className="flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-amber-400 transition hover:bg-slate-800 hover:text-amber-300 lg:justify-start lg:px-3.5"
            >
              <Crown size={18} />
              <span className="hidden lg:inline">Owner Portal</span>
            </button>
          </>
        )}
      </nav>

      {/* User / Logout — org identity only */}
      <div className="border-t border-slate-800 px-2 py-4 lg:px-4 lg:py-5">
        <div className="mb-3 hidden rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2.5 lg:block">
          <p className="text-xs font-medium text-slate-200">{user?.username}</p>
          {user?.organization_name && (
            <div className="mt-1 flex items-center gap-1.5">
              {user.organization_logo ? (
                <img
                  src={user.organization_logo}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded object-cover"
                />
              ) : (
                <Building2 size={12} className="shrink-0 text-slate-400" />
              )}
              <span className="truncate text-[10px] text-slate-400">{user.organization_name}</span>
            </div>
          )}
          <span
            className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${roleColor}`}
          >
            <RoleIcon size={10} />
            {roleLabel}
          </span>
        </div>
        <ThemeToggle variant="sidebar" />
        <button
          onClick={logout}
          className="mt-2 btn-secondary w-full border-slate-700 bg-transparent px-2 text-slate-100 hover:bg-slate-800 lg:px-4"
        >
          <LogOut size={16} />
          <span className="hidden lg:inline">Log out</span>
        </button>
      </div>
    </aside>
  );
}
