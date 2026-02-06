import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import { useAuth } from "../components/AuthProvider";

function pageTitle(pathname) {
  if (pathname.startsWith("/app/matches")) return "Matches";
  if (pathname.startsWith("/app/teams")) return "Team Management";
  if (pathname.startsWith("/app/incidents")) return "Incidents";
  if (pathname.startsWith("/app/analytics")) return "Analytics";
  return "Dashboard";
}

export default function AppLayout() {
  const { logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  function onLogout() {
    logout();
    nav("/login");
  }

  return (
    <div className="min-h-screen flex bg-[#F3F4F6]">
      <Sidebar />

      <div className="flex-1">
        {/* Top bar */}
        <div className="h-16 bg-white border-b flex items-center justify-between px-8">
          <div className="text-lg font-medium">{pageTitle(loc.pathname)}</div>

          <button
            onClick={onLogout}
            className="rounded-md bg-gray-900 px-4 py-2 text-sm text-white"
          >
            Logout
          </button>
        </div>

        {/* Content */}
        <div className="p-8">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
