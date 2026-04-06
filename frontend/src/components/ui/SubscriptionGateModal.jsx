import { ShieldAlert } from "lucide-react";

/**
 * Modal that warns users about a premium-only feature.
 * Org Admins → "Upgrade" (redirects to subscription page).
 * Other roles → "Contact your Org Manager".
 *
 * Usage:
 *   const { gateModal } = useSubscriptionGate();
 *   <SubscriptionGateModal {...gateModal} />
 */
export default function SubscriptionGateModal({ open, featureName, close, confirm, isOrgAdmin }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-6 shadow-xl mx-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
            <ShieldAlert size={20} className="text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {isOrgAdmin ? "Premium Feature" : "Subscription Required"}
            </h3>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {isOrgAdmin
                ? `"${featureName || "This feature"}" requires a Premium subscription. Upgrade now to unlock full access.`
                : "Your organisation's subscription does not include this feature. Please contact your Org Manager to upgrade."}
            </p>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={close}
            className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            Cancel
          </button>
          {isOrgAdmin ? (
            <button
              type="button"
              onClick={confirm}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition"
            >
              Go to Subscription
            </button>
          ) : (
            <button
              type="button"
              onClick={close}
              className="rounded-lg bg-slate-600 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 transition"
            >
              OK
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
