import { ShieldAlert, ArrowLeft, Lock, MessageSquare } from "lucide-react";
import { Link } from "react-router-dom";
import { PageContainer } from "../components/ui";
import useAuth from "../hooks/useAuth";

/**
 * Shown to non-OrgAdmin users when their org is on the Free plan.
 * They cannot access most features — must contact their Org Manager.
 */
export default function SubscriptionRequired() {
  const { user } = useAuth();

  return (
    <PageContainer className="flex items-center justify-center min-h-[60vh]">
      <div className="max-w-lg w-full rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-lg dark:border-amber-700 dark:bg-slate-800">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
          <Lock size={32} className="text-amber-600 dark:text-amber-400" />
        </div>

        <h1 className="mt-5 text-xl font-bold text-slate-800 dark:text-white">
          Premium Feature
        </h1>

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          This feature requires a <span className="font-semibold text-amber-600 dark:text-amber-400">Premium subscription</span>.
          Your organization is currently on the Free plan.
        </p>

        <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50 p-4">
          <div className="flex items-center justify-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
            <MessageSquare size={16} className="text-blue-500" />
            Contact your Organization Manager
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ask them to upgrade to Premium to unlock all features for your team.
          </p>
        </div>

        <div className="mt-4 text-xs text-slate-400 dark:text-slate-500">
          Logged in as <span className="font-medium">{user?.email || "—"}</span>
          {user?.organization_name && <> · {user.organization_name}</>}
        </div>

        <Link
          to="/app/dashboard"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-slate-800 dark:bg-slate-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 dark:hover:bg-slate-500 transition"
        >
          <ArrowLeft size={16} />
          Back to Dashboard
        </Link>
      </div>
    </PageContainer>
  );
}
