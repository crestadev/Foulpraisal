/**
 * PublicLayout — Polished header + dual-theme background + content for public web pages.
 * Supports both platform landing (no orgSlug) and org-scoped pages (with orgSlug).
 */
import { Link, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { Search, LogIn, Sun, Moon, Menu, X, Home, Radio, Trophy, Calendar, Users, ArrowLeft, Mail } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import AppLogo from "../ui/AppLogo";
import useAuth from "../../hooks/useAuth";
import useTheme from "../../contexts/ThemeContext";
import { PublicOrgProvider } from "../../contexts/PublicOrgContext";
import usePublicOrg from "../../contexts/PublicOrgContext";

function OrgBrandedHeader() {
  const { org } = usePublicOrg();
  if (!org) return null;
  return (
    <div className="flex items-center gap-2.5">
      {org.logo_url && (
        <img src={org.logo_url} alt="" className="h-7 w-7 rounded-lg object-cover shadow-sm" />
      )}
      <span className="text-sm font-bold tracking-tight text-slate-800 dark:text-white">{org.name}</span>
    </div>
  );
}

export default function PublicLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { orgSlug } = useParams();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [q, setQ] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef(null);

  const prefix = orgSlug ? `/${orgSlug}` : "";

  const NAV_LINKS = orgSlug
    ? [
        { to: `${prefix}`, label: "Home", icon: Home },
        { to: `${prefix}/live`, label: "Live", icon: Radio },
        { to: `${prefix}/results`, label: "Results", icon: Trophy },
        { to: `${prefix}/fixtures`, label: "Fixtures", icon: Calendar },
        { to: `${prefix}/teams`, label: "Teams", icon: Users },
        { to: `${prefix}/contact`, label: "Contact", icon: Mail },
      ]
    : [
        { to: "/", label: "Home", icon: Home },
        { to: "/contact", label: "Contact", icon: Mail },
      ];

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handler = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMobileOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [mobileOpen]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (q.trim()) {
      navigate(`${prefix}/search?q=${encodeURIComponent(q.trim())}`);
      setQ("");
    }
  };

  const isActive = (to) => to === prefix || to === "/" ? pathname === to : pathname === to || pathname.startsWith(to + "/");

  return (
    <PublicOrgProvider>
    <div className="relative flex min-h-screen flex-col text-slate-900 dark:text-slate-100">
      {/* ── Fixed background images — light & dark ── */}
      <div
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-80 transition-opacity duration-500 dark:opacity-0"
        style={{ backgroundImage: "url('/bg-light.png')" }}
      />
      <div
        className="fixed inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-0 transition-opacity duration-500 dark:opacity-80"
        style={{ backgroundImage: "url('/bg-dark.png')" }}
      />

      {/* ── Header ── */}
      <header className="sticky top-0 z-40 border-b border-white/50 bg-white/70 shadow-lg shadow-black/[0.03] backdrop-blur-xl dark:border-slate-800/60 dark:bg-slate-900/70 dark:shadow-black/20">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
          {/* Logo + Org branding */}
          <Link to="/" className="flex shrink-0 items-center gap-2 transition-opacity hover:opacity-80">
            <AppLogo variant="sidebar" className="text-slate-800 dark:text-white" />
          </Link>
          {orgSlug && (
            <>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <OrgBrandedHeader />
              <Link
                to="/"
                className="ml-1 hidden items-center gap-1 rounded-full border border-slate-200/60 bg-white/50 px-2.5 py-1 text-[11px] font-medium text-slate-500 backdrop-blur-sm transition-all duration-200 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-600 active:scale-95 dark:border-slate-700/60 dark:bg-slate-800/50 dark:text-slate-400 dark:hover:border-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400 sm:inline-flex"
              >
                <ArrowLeft size={11} />
                All Orgs
              </Link>
            </>
          )}

          {/* Desktop nav */}
          <nav className="ml-2 hidden items-center gap-0.5 md:flex">
            {NAV_LINKS.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                className={`relative rounded-lg px-3 py-2 text-[13px] font-medium tracking-wide transition-all duration-200 ${
                  isActive(to)
                    ? "bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
                    : "text-slate-500 hover:bg-slate-500/5 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
                }`}
              >
                {label}
                {isActive(to) && (
                  <span className="absolute inset-x-2 -bottom-[15px] h-0.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                )}
              </Link>
            ))}
          </nav>

          <div className="flex-1" />

          {/* Search */}
          <form onSubmit={handleSearch} className="hidden sm:block">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search..."
                className="w-40 rounded-full border border-slate-200/80 bg-white/80 py-2 pl-9 pr-3 text-xs text-slate-700 placeholder-slate-400 outline-none backdrop-blur-sm transition-all duration-300 focus:w-56 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/10 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20 lg:w-48"
              />
            </div>
          </form>

          {/* Theme toggle */}
          <button
            onClick={toggleTheme}
            className="group relative rounded-full p-2 text-slate-500 transition-all duration-200 hover:bg-slate-200/50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/50 dark:hover:text-white"
            aria-label="Toggle theme"
          >
            {theme === "dark"
              ? <Sun size={18} className="transition-transform duration-300 group-hover:rotate-45" />
              : <Moon size={18} className="transition-transform duration-300 group-hover:-rotate-12" />}
          </button>

          {/* Auth button */}
          {user ? (
            <Link
              to={user.is_system_owner ? "/owner" : "/app/dashboard"}
              className="hidden shrink-0 rounded-full bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 transition-all duration-200 hover:bg-blue-500 hover:shadow-lg hover:shadow-blue-600/30 active:scale-[0.97] sm:inline-flex"
            >
              Go to Workspace
            </Link>
          ) : (
            <Link
              to="/login"
              className="hidden shrink-0 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/60 px-4 py-2 text-xs font-medium text-slate-600 backdrop-blur-sm transition-all duration-200 hover:border-blue-300 hover:bg-blue-50/80 hover:text-blue-600 active:scale-[0.97] dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400 sm:inline-flex"
            >
              <LogIn size={13} /> Sign In
            </Link>
          )}

          {/* Mobile hamburger */}
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-200/50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/50 dark:hover:text-white md:hidden"
            aria-label="Menu"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {/* Accent bar */}
        <div className="h-[2px] bg-gradient-to-r from-blue-500/60 via-indigo-500/40 to-cyan-400/60" />
      </header>

      {/* ── Mobile menu overlay ── */}
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-black/25 backdrop-blur-sm md:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* ── Mobile slide-down menu ── */}
      <div
        ref={menuRef}
        className={`fixed left-0 right-0 top-[58px] z-30 border-b border-white/40 bg-white/90 shadow-xl backdrop-blur-xl transition-all duration-300 ease-out dark:border-slate-800/60 dark:bg-slate-900/90 sm:top-[66px] md:hidden ${
          mobileOpen ? "translate-y-0 opacity-100" : "-translate-y-4 opacity-0 pointer-events-none"
        }`}
      >
        <nav className="mx-auto max-w-7xl divide-y divide-slate-100/80 px-4 dark:divide-slate-800/60">
          {orgSlug && (
            <Link
              to="/"
              className="flex items-center gap-3 py-3.5 text-sm font-medium text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
            >
              <ArrowLeft size={18} className="text-slate-400" />
              All Organisations
            </Link>
          )}
          {NAV_LINKS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className={`flex items-center gap-3 py-3.5 text-sm font-medium transition-colors ${
                isActive(to)
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <Icon size={18} className={isActive(to) ? "text-blue-600 dark:text-blue-400" : "text-slate-400"} />
              {label}
              {isActive(to) && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />}
            </Link>
          ))}
        </nav>

        <form onSubmit={handleSearch} className="border-t border-slate-100/80 px-4 py-3 dark:border-slate-800/60">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search teams or matches..."
              className="w-full rounded-lg border border-slate-200/80 bg-white/80 py-2.5 pl-9 pr-3 text-sm text-slate-700 placeholder-slate-400 outline-none focus:border-blue-400 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:placeholder-slate-500"
            />
          </div>
        </form>

        <div className="border-t border-slate-100/80 px-4 py-3 dark:border-slate-800/60">
          {user ? (
            <Link to={user.is_system_owner ? "/owner" : "/app/dashboard"} className="block w-full rounded-lg bg-blue-600 py-2.5 text-center text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-colors hover:bg-blue-500">
              Go to Workspace
            </Link>
          ) : (
            <Link to="/login" className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200/80 bg-white/60 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800">
              <LogIn size={14} /> Sign In
            </Link>
          )}
        </div>
      </div>

      {/* ── Content ── */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <Outlet />
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-slate-200/30 bg-white/70 shadow-[0_-2px_8px_rgba(0,0,0,0.04)] backdrop-blur-xl dark:border-slate-700/40 dark:bg-slate-900/70">
        <div className="h-[2px] bg-gradient-to-r from-cyan-400/40 via-indigo-500/30 to-blue-500/40" />
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
          <AppLogo variant="sidebar" className="text-slate-800 dark:text-white" />
          <div className="flex items-center gap-4">
            <Link
              to={orgSlug ? `/${orgSlug}/contact` : "/contact"}
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
            >
              <Mail size={12} /> Contact Us
            </Link>
            {orgSlug && (
              <Link
                to="/contact"
                className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
              >
                <Mail size={12} /> Platform Support
              </Link>
            )}
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">&copy; {new Date().getFullYear()} Foulpraisal</p>
          </div>
        </div>
      </footer>
    </div>
    </PublicOrgProvider>
  );
}
