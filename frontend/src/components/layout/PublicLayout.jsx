/**
 * PublicLayout — Minimal header + content for unauthenticated public web pages.
 * No sidebar, no dashboard chrome. Just branding + navigation.
 */
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Search, LogIn } from "lucide-react";
import { useState } from "react";
import AppLogo from "../ui/AppLogo";
import useAuth from "../../hooks/useAuth";

const NAV_LINKS = [
  { to: "/live", label: "Live" },
  { to: "/results", label: "Results" },
  { to: "/fixtures", label: "Fixtures" },
  { to: "/teams", label: "Teams" },
];

export default function PublicLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [q, setQ] = useState("");

  const handleSearch = (e) => {
    e.preventDefault();
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <AppLogo variant="sidebar" className="text-white" />
          </Link>

          <nav className="hidden items-center gap-0.5 md:flex">
            {NAV_LINKS.map(({ to, label }) => {
              const active = pathname === to || pathname.startsWith(to + "/");
              return (
                <Link
                  key={to}
                  to={to}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          {/* Search */}
          <form onSubmit={handleSearch} className="ml-auto flex items-center gap-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search..."
                className="w-36 rounded-lg border border-slate-700 bg-slate-800 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none transition focus:w-52 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 sm:w-44"
              />
            </div>
          </form>

          {/* Sign In / Workspace entry */}
          {user ? (
            <Link
              to={user.is_system_owner ? "/owner" : "/app/dashboard"}
              className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              Go to Workspace
            </Link>
          ) : (
            <Link
              to="/login"
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
            >
              <LogIn size={13} /> Sign In
            </Link>
          )}
        </div>

        {/* Mobile nav */}
        <div className="flex gap-1 overflow-x-auto border-t border-slate-800/50 px-4 py-1.5 md:hidden">
          {[{ to: "/", label: "Home" }, ...NAV_LINKS].map(({ to, label }) => {
            const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                  active ? "bg-blue-600 text-white" : "text-slate-400 hover:bg-slate-800"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center justify-center">
            <p className="text-sm text-slate-500">&copy; {new Date().getFullYear()} Foulpraisal. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
