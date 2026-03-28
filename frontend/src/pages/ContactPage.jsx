import { Link } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import Sidebar from "../components/layout/Sidebar";
import OwnerSidebar from "../components/layout/OwnerSidebar";
import Contact from "./Contact";
import { Loader2 } from "lucide-react";

/**
 * Smart wrapper: renders Contact inside the app shell (with Sidebar)
 * for authenticated users, or inside a minimal public layout for guests.
 */
export default function ContactPage() {
  const { user, loading } = useAuth();
  const { isSystemOwner } = useAccess();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Loader2 size={28} className="animate-spin text-blue-500" />
      </div>
    );
  }

  // Authenticated → app shell with sidebar (owner sees OwnerSidebar)
  if (user) {
    const SidebarComponent = isSystemOwner ? OwnerSidebar : Sidebar;
    return (
      <div className="flex h-screen overflow-hidden bg-slate-100 dark:bg-slate-900">
        <SidebarComponent />
        <main className="flex-1 overflow-y-auto bg-[radial-gradient(circle_at_top,rgba(59,130,246,0.06),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(14,165,233,0.08),transparent_30%)]">
          <Contact />
        </main>
      </div>
    );
  }

  // Guest → minimal public layout
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-700 dark:bg-slate-800/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="text-xl font-black tracking-tight text-slate-800 dark:text-white">
            Foulpraisal
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition"
          >
            Log in
          </Link>
        </div>
      </header>
      <Contact />
    </div>
  );
}
