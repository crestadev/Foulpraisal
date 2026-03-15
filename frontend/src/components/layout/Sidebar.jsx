import { NavLink } from "react-router-dom";
import { LayoutDashboard, Upload, LogOut, Shield, Users, Eye, Film, Settings, UsersRound } from "lucide-react";
import useAuth from "../../hooks/useAuth";

const ROLE_LABELS = {
  admin: "Administrator",
  analyst: "Analyst",
  referee: "Referee",
};

const ROLE_COLORS = {
  admin: "bg-purple-500/20 text-purple-300",
  analyst: "bg-blue-500/20 text-blue-300",
  referee: "bg-emerald-500/20 text-emerald-300",
};

const ROLE_ICONS = {
  admin: Shield,
  analyst: Users,
  referee: Eye,
};

const allNavItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: null },
  { to: "/matches", label: "Matches", icon: Film, roles: null },
  { to: "/upload", label: "Upload / Analyze", icon: Upload, roles: ["admin", "analyst"] },
  { to: "/teams", label: "Teams", icon: UsersRound, roles: null },
  { to: "/settings", label: "Settings", icon: Settings, roles: null },
];

export default function Sidebar() {
  const { logout, user } = useAuth();
  const role = user?.role || "analyst";
  const RoleIcon = ROLE_ICONS[role] || Users;

  const navItems = allNavItems.filter(
    (item) => item.roles === null || item.roles.includes(role)
  );

  return (
    <aside className="flex h-screen w-20 shrink-0 flex-col border-r border-slate-800/70 bg-slate-900 text-slate-100 sm:w-24 lg:w-72">
      {/* Brand */}
      <div className="border-b border-slate-800 px-3 py-5 lg:px-6 lg:py-6">
        <span className="mt-0 block text-center text-base font-black tracking-tight sm:text-lg lg:mt-2 lg:text-left lg:text-2xl">
          F
          <span className="hidden lg:inline">oulpraisal</span>
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-2 px-2 py-5 lg:px-4">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition lg:justify-start lg:px-3.5 ${
                isActive
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-900/30"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`
            }
          >
            <Icon size={18} />
            <span className="hidden lg:inline">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* User / Logout */}
      <div className="border-t border-slate-800 px-2 py-4 lg:px-4 lg:py-5">
        <div className="mb-3 hidden rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2.5 lg:block">
          <p className="text-xs font-medium text-slate-200">{user?.username}</p>
          <span
            className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${ROLE_COLORS[role] || ROLE_COLORS.analyst}`}
          >
            <RoleIcon size={10} />
            {ROLE_LABELS[role] || role}
          </span>
        </div>
        <button
          onClick={logout}
          className="btn-secondary w-full border-slate-700 bg-transparent px-2 text-slate-100 hover:bg-slate-800 lg:px-4"
        >
          <LogOut size={16} />
          <span className="hidden lg:inline">Log out</span>
        </button>
      </div>
    </aside>
  );
}
