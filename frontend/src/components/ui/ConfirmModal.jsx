import { AlertTriangle } from "lucide-react";

/**
 * Reusable confirmation modal that replaces raw browser confirm() dialogs.
 *
 * @param {boolean}  open        - Whether the modal is visible
 * @param {function} onClose     - Called when the user cancels
 * @param {function} onConfirm   - Called when the user confirms
 * @param {string}   title       - Modal heading
 * @param {string}   body        - Descriptive warning text
 * @param {string}   confirmText - Confirm button label (default "Confirm")
 * @param {string}   cancelText  - Cancel button label  (default "Cancel")
 * @param {"danger"|"warning"} variant - Controls confirm button colour
 * @param {boolean}  loading     - Disables buttons while an action is in-flight
 */
export default function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title = "Are you sure?",
  body = "",
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "danger",
  loading = false,
}) {
  if (!open) return null;

  const confirmBtnClass =
    variant === "danger"
      ? "bg-red-600 hover:bg-red-700 focus:ring-red-500 text-white"
      : "bg-amber-600 hover:bg-amber-700 focus:ring-amber-500 text-white";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-6 shadow-xl mx-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40">
            <AlertTriangle size={20} className="text-red-600 dark:text-red-400" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
            {body && (
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                {body}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 ${confirmBtnClass}`}
          >
            {loading ? "Processing..." : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
