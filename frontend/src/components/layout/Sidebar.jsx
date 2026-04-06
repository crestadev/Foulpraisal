import { NavLink, useNavigate } from "react-router-dom";
import * as Icons from "lucide-react";
import useAuth from "../../hooks/useAuth";
import useAccess from "../../hooks/useAccess";
import ThemeToggle from "../ui/ThemeToggle";
import AppLogo from "../ui/AppLogo";
import { ROLES, ROLE_LABELS, ROLE_COLORS } from "../../config/roles";
import { getNavForRole } from "../../config/navigation";

const {
  LogOut, Shield, Users, Eye, Crown, Building2, ShieldCheck,
  Trophy, ClipboardList, UsersRound,
} = Icons;

/* Role icon mapping */
const ORG_ROLE_ICONS = {
  [ROLES.ORG_ADMIN]: Shield,
  [ROLES.COMPETITION_MANAGER]: Trophy,
  [ROLES.TEAM_MANAGER]: UsersRound,
  [ROLES.REFEREE]: Eye,
  [ROLES.ANALYST]: ClipboardList,
};

function NavItem({ to, label, iconName }) {
  const Icon = Icons[iconName] || Icons.Circle;
  return (
    <NavLink
      to={to}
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
  const { hasPlanFeature, isSystemOwner, roleName } = useAccess();
  const navigate = useNavigate();

  const orgRoleName = roleName || "analyst";
  const orgRoleDisplay = user?.org_role_display_name;
  const RoleIcon = ORG_ROLE_ICONS[orgRoleName] || Users;
  const roleLabel = orgRoleDisplay || ROLE_LABELS[orgRoleName] || orgRoleName;
  const roleColor = ROLE_COLORS[orgRoleName] || "bg-blue-500/20 text-blue-300";
  const restricted = user?.organization_access_status === "restricted";

  // Paths blocked when the org is restricted (unverified)
  const restrictedPaths = ["/app/members", "/app/subscription", "/app/live-mode", "/app/fixtures/create"];

  // Get role-specific navigation config
  const navConfig = getNavForRole(orgRoleName);

  return (
    <aside className="flex h-screen w-20 shrink-0 flex-col border-r border-slate-800/70 bg-slate-900 text-slate-100 sm:w-24 lg:w-72">
      {/* Brand + Shell Label */}
      <div className="border-b border-slate-800 px-3 py-4 lg:px-5 lg:py-5">
        <div className="flex items-center justify-center lg:justify-start">
          <span className="lg:hidden">
            <AppLogo variant="sidebar" iconOnly className="text-white" />
          </span>
          <span className="hidden lg:inline-flex">
            <AppLogo variant="sidebar" className="text-white" />
          </span>
        </div>
      </div>

      {/* Role-specific navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-4 lg:px-4">
        {/* Verification banner (org_admin only when unverified) */}
        {restricted && orgRoleName === ROLES.ORG_ADMIN && (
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

        {navConfig.sections.map((section, si) => {
          const items = section.items.filter((item) => {
            if (item.feature && !hasPlanFeature(item.feature)) return false;
            if (restricted && restrictedPaths.includes(item.to)) return false;
            return true;
          });
          if (items.length === 0) return null;
          return (
            <div key={si}>
              {section.label && (
                <>
                  {si > 0 && <div className="my-3 border-t border-slate-700/60" />}
                  <p className="mb-1 hidden px-3.5 text-[10px] font-bold uppercase tracking-widest text-slate-500 lg:block">
                    {section.label}
                  </p>
                </>
              )}
              {!section.label && si > 0 && <div className="my-3 border-t border-slate-700/60" />}
              {items.map((item) => (
                <NavItem key={item.to} to={item.to} label={item.label} iconName={item.icon} />
              ))}
            </div>
          );
        })}

        {/* Owner portal link */}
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

      {/* User / Logout */}
      <div className="border-t border-slate-800 px-2 py-4 lg:px-4 lg:py-5">
        <div className="mb-3 hidden rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2.5 lg:block">
          <p className="text-xs font-medium text-slate-200">{user?.username}</p>
          {user?.organization_name && (
            <div className="mt-1 flex items-center gap-1.5">
              {user.organization_logo ? (
                <img src={user.organization_logo} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
              ) : (
                <Building2 size={12} className="shrink-0 text-slate-400" />
              )}
              <span className="truncate text-[10px] text-slate-400">{user.organization_name}</span>
            </div>
          )}
          <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${roleColor}`}>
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
