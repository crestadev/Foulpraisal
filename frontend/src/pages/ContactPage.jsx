import { Link } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import Contact from "./Contact";
import { Loader2 } from "lucide-react";

/**
 * Smart wrapper: renders Contact directly for authenticated users
 * (AppLayout already provides the sidebar), or inside a minimal
 * public layout for guests.
 */
export default function ContactPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Loader2 size={28} className="animate-spin text-blue-500" />
      </div>
    );
  }

  // Authenticated → rendered inside AppLayout which provides sidebar
  if (user) {
    return <Contact />;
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
