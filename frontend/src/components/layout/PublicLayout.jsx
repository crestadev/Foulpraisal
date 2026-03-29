/**
 * PublicLayout — Minimal header + content for unauthenticated public web pages.
 * No sidebar, no dashboard chrome. Just branding + navigation.
 */
import { Link, Outlet, useLocation } from "react-router-dom";
import AppLogo from "../ui/AppLogo";

const NAV_LINKS = [
  { to: "/public", label: "Home" },
  { to: "/public/matches", label: "Matches" },
  { to: "/public/teams", label: "Teams" },
];

export default function PublicLayout() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/public" className="flex items-center gap-2">
            <AppLogo variant="sidebar" className="text-white" />
          </Link>

          <nav className="flex items-center gap-1">
            {NAV_LINKS.map(({ to, label }) => {
              const active = pathname === to || (to !== "/public" && pathname.startsWith(to));
              return (
                <Link
                  key={to}
                  to={to}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
            <span className="mx-2 h-5 w-px bg-slate-700" />
            <Link
              to="/login"
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
            >
              Sign In
            </Link>
          </nav>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 py-6 text-center text-sm text-slate-500 sm:px-6 lg:px-8">
          &copy; {new Date().getFullYear()} Foulpraisal. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
