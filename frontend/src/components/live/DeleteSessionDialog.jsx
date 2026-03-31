/**
 * DeleteSessionDialog — confirmation dialog before permanent session delete.
 */
export default function DeleteSessionDialog({ open, onConfirm, onCancel }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
          Delete Session Permanently?
        </h3>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          This will permanently remove the session, its full recording, all
          incidents, and all incident clips. This action cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition"
          >
            Delete Permanently
          </button>
        </div>
      </div>
    </div>
  );
}
