import { useEffect } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

export default function DeleteConfirmModal({
  matchTitle,
  onConfirm,
  onCancel,
  loading,
}) {
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onCancel]);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100">
            <AlertTriangle size={20} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Delete Match
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Permanently delete &ldquo;{matchTitle}&rdquo; and all analysis
              results? This cannot be undone.
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} disabled={loading} className="btn-secondary">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={loading} className="btn-danger">
            {loading && <Loader2 size={14} className="animate-spin" />}
            {loading ? "Deleting\u2026" : "Delete Permanently"}
          </button>
        </div>
      </div>
    </div>
  );
}
