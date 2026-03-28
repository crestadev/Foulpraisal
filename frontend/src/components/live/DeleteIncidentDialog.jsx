/**
 * DeleteIncidentDialog — confirmation dialog before permanent incident delete.
 */
export default function DeleteIncidentDialog({ open, onConfirm, onCancel }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-800 p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-200">
          Delete Incident?
        </h3>
        <p className="mt-2 text-sm text-slate-400">
          This will permanently remove the incident record and its clip file.
          This cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 transition"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition"
          >
            Delete Incident
          </button>
        </div>
      </div>
    </div>
  );
}
