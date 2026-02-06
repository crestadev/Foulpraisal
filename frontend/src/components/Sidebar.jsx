import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  AlertTriangle,
  BarChart3,
  Radio,
  Upload,
} from "lucide-react";
import { useAuth } from "./AuthProvider";

const items = [
  {
    to: "/app/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    allow: ["ORG_ADMIN", "MANAGER", "COACH", "REFEREE", "ANALYST"],
  },
  {
    to: "/app/matches",
    label: "Matches",
    icon: CalendarDays,
    allow: ["ORG_ADMIN", "MANAGER", "COACH", "REFEREE", "ANALYST"],
  },
  {
    to: "/app/upload",
    label: "Upload Mode",
    icon: Upload,
    allow: ["ORG_ADMIN", "MANAGER", "ANALYST"],
  },
  {
    to: "/app/live",
    label: "Live Mode",
    icon: Radio,
    allow: ["ORG_ADMIN", "REFEREE"],
    premiumOnly: true,
  },
  {
    to: "/app/incidents",
    label: "Incidents",
    icon: AlertTriangle,
    allow: ["ORG_ADMIN", "REFEREE", "ANALYST", "MANAGER"],
  },
  {
    to: "/app/teams",
    label: "Team Management",
    icon: Users,
    allow: ["ORG_ADMIN", "MANAGER"],
  },
  {
    to: "/app/analytics",
    label: "Analytics",
    icon: BarChart3,
    allow: ["ORG_ADMIN", "ANALYST"],
  },
];

export default function Sidebar() {
  const loc = useLocation();
  const { user } = useAuth();

  const role = user?.role || null;
  const plan = user?.organisation?.subscription_plan || "FREE";
  const isPremium = plan === "PREMIUM";

  // role filter + premium-only filter
  const visible = items.filter((i) => {
    if (!role) return false;
    if (!i.allow.includes(role)) return false;
    if (i.premiumOnly && !isPremium) return false;
    return true;
  });

  return (
    <aside className="w-[240px] bg-[#0A4C8A] text-white min-h-screen flex flex-col">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 py-6">
        <div className="h-10 w-10 rounded-full bg-orange-200 grid place-items-center text-[#0A4C8A] font-bold">
          FP
        </div>
        <div>
          <div className="text-xl font-semibold leading-tight">Foulpraisal</div>
          <div className="text-xs text-white/70 mt-1">
            Plan: <span className="font-medium">{plan}</span>
          </div>
        </div>
      </div>

      {/* Menu */}
      <nav className="px-4 space-y-2">
        {visible.map((it) => {
          const active =
            loc.pathname === it.to || loc.pathname.startsWith(it.to + "/");
          const Icon = it.icon;

          return (
            <Link
              key={it.to}
              to={it.to}
              className={[
                "flex items-center justify-between rounded-md px-3 py-2 text-sm",
                active ? "bg-white/15" : "hover:bg-white/10",
              ].join(" ")}
            >
              <div className="flex items-center gap-3">
                <Icon size={18} />
                <span>{it.label}</span>
              </div>

              {/* badges */}
              {it.premiumOnly && isPremium && (
                <span className="text-[10px] rounded-full bg-white/20 px-2 py-1">
                  PREMIUM
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="flex-1" />
      <div className="px-4 py-4 text-xs text-white/70">© Foulpraisal</div>
    </aside>
  );
}
