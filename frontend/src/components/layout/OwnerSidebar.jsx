import { NavLink, useNavigate } from "react-router-dom";
import {
  Crown, Building2, Users, Activity, CreditCard, LogOut, ArrowLeft, MessageSquare, BarChart3, ShieldCheck, Receipt,
} from "lucide-react";
import useAuth from "../../hooks/useAuth";
import ThemeToggle from "../ui/ThemeToggle";
import AppLogo from "../ui/AppLogo";

const ownerNavItems = [
  { to: "/owner", label: "Overview", icon: Crown, end: true },
  { to: "/owner/organizations", label: "Organizations", icon: Building2 },
  { to: "/owner/users", label: "Users", icon: Users },
  { to: "/owner/subscriptions", label: "Subscriptions", icon: CreditCard },
  { to: "/owner/billing", label: "Billing", icon: Receipt },
  { to: "/owner/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/owner/support-messages", label: "Support Messages", icon: MessageSquare },
  { to: "/owner/verifications", label: "Verifications", icon: ShieldCheck },
  { to: "/owner/audit-logs", label: "Audit Logs", icon: Activity },
];

function NavItem({ to, label, icon: Icon, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition lg:justify-start lg:px-3.5 ${
          isActive
            ? "bg-amber-600 text-white shadow-lg shadow-amber-900/30"
            : "text-slate-300 hover:bg-slate-800 hover:text-white"
        }`
      }
    >
      <Icon size={18} />
      <span className="hidden lg:inline">{label}</span>
    </NavLink>
  );
}

export default function OwnerSidebar() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();

  return (
    <aside className="flex h-screen w-20 shrink-0 flex-col border-r border-slate-800/70 bg-slate-900 text-slate-100 sm:w-24 lg:w-72">
      {/* Brand */}
      <div className="border-b border-slate-800 px-3 py-4 lg:px-5 lg:py-5">
        <div className="flex items-center justify-center lg:justify-start">
          <span className="lg:hidden">
            <AppLogo variant="sidebar" iconOnly className="text-white" />
          </span>
          <span className="hidden lg:inline-flex">
            <AppLogo variant="sidebar" className="text-white" />
          </span>
        </div>
        <p className="mt-1.5 hidden text-[10px] font-bold uppercase tracking-widest text-amber-400 lg:block lg:pl-[38px]">
          Owner Portal
        </p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-4 lg:px-4">
        {ownerNavItems.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}

        {/* Switch to Org workspace */}
        {user?.organization_name && (
          <>
            <div className="my-3 border-t border-slate-700/60" />
            <button
              onClick={() => navigate("/app/dashboard")}
              className="flex w-full items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-400 transition hover:bg-slate-800 hover:text-white lg:justify-start lg:px-3.5"
            >
              <ArrowLeft size={18} />
              <span className="hidden lg:inline">Org Workspace</span>
            </button>
          </>
        )}
      </nav>

      {/* User / Logout */}
      <div className="border-t border-slate-800 px-2 py-4 lg:px-4 lg:py-5">
        <div className="mb-3 hidden rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2.5 lg:block">
          <p className="text-xs font-medium text-slate-200">{user?.username}</p>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <Crown size={10} />
            System Owner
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
