/**
 * PublishConfirmationModal — shown once after stopping a public live session.
 * Asks whether to publish the linked Match to the public site.
 */
import { useState } from "react";
import { Globe, Lock, AlertTriangle } from "lucide-react";

export default function PublishConfirmationModal({ session, onConfirm, onCancel }) {
  const [submitting, setSubmitting] = useState(false);

  const handleChoice = async (publish) => {
    setSubmitting(true);
    try {
      await onConfirm(publish);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-6 shadow-2xl">
        {/* Icon */}
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
          <AlertTriangle size={22} className="text-amber-600 dark:text-amber-400" />
        </div>

        <h3 className="text-center text-lg font-semibold text-slate-900 dark:text-white">
          Publish to Public Site?
        </h3>
        <p className="mt-2 text-center text-sm text-slate-500 dark:text-slate-400">
          This live session was <span className="font-medium text-emerald-600 dark:text-emerald-400">public</span> while running.
          Would you like to publish the completed match record to the public site?
        </p>

        {session?.name && (
          <p className="mt-2 text-center text-xs text-slate-400 dark:text-slate-500">
            Session: <span className="font-medium text-slate-600 dark:text-slate-300">{session.name}</span>
          </p>
        )}

        <p className="mt-3 text-center text-xs text-slate-400 dark:text-slate-500">
          You can always change this later from the Match page.
        </p>

        {/* Choice buttons */}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            onClick={() => handleChoice(false)}
            disabled={submitting}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-600 px-4 py-3 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition disabled:opacity-50"
          >
            <Lock size={18} className="text-slate-400" />
            <span>Keep Org Only</span>
            <span className="text-[10px] text-slate-400 font-normal">Not visible publicly</span>
          </button>
          <button
            onClick={() => handleChoice(true)}
            disabled={submitting}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition disabled:opacity-50"
          >
            <Globe size={18} className="text-emerald-500" />
            <span>Publish</span>
            <span className="text-[10px] text-emerald-500 dark:text-emerald-400 font-normal">Visible on public site</span>
          </button>
        </div>

        {/* Skip / dismiss */}
        <button
          onClick={onCancel}
          disabled={submitting}
          className="mt-3 w-full text-center text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition disabled:opacity-50"
        >
          Decide later
        </button>
      </div>
    </div>
  );
}
