import { Link } from "react-router-dom";
import { ShieldOff, Mail } from "lucide-react";
import useAuth from "../hooks/useAuth";
import ThemeToggle from "../components/ui/ThemeToggle";

export default function OrganizationSuspended() {
  const { logout } = useAuth();

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900 px-4">
      <div className="absolute right-4 top-4"><ThemeToggle variant="overlay" /></div>
      <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-8 shadow-xl dark:border-red-800/50 dark:bg-slate-800">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
            <ShieldOff size={32} className="text-red-600 dark:text-red-400" />
          </div>

          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Organization Suspended
          </h1>

          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Your organization has been suspended and access to the platform is
            currently restricted. If you believe this is an error, please reach
            out to our support team for assistance.
          </p>

          <div className="mt-6 w-full space-y-3">
            <Link
              to="/app/contact"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition"
            >
              <Mail size={16} />
              Contact Support
            </Link>
            <button
              onClick={logout}
              className="flex w-full items-center justify-center rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 transition dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Log Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
