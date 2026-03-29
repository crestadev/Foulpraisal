/**
 * TrimAnalysisResultCard — displays the AI analysis result from a trim review.
 * Shows score, label, and offers save/discard actions.
 */
import { ShieldCheck, ShieldAlert, AlertTriangle, Save, X } from "lucide-react";

export default function TrimAnalysisResultCard({
  result,
  saving,
  onSave,
  onDiscard,
}) {
  if (!result) return null;

  const { ai_score, ai_label, ai_metadata, actual_duration } = result;
  const hasError = ai_metadata?.error;
  const score = ai_score != null ? (ai_score * 100).toFixed(1) : null;

  const isFoul = ai_label === "foul";

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4">
      <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-3 flex items-center gap-2">
        {hasError ? (
          <AlertTriangle size={16} className="text-amber-400" />
        ) : isFoul ? (
          <ShieldAlert size={16} className="text-red-400" />
        ) : (
          <ShieldCheck size={16} className="text-green-400" />
        )}
        Analysis Result
      </h4>

      {hasError ? (
        <div className="rounded-lg bg-amber-900/20 border border-amber-800/40 p-3 mb-3">
          <p className="text-xs text-amber-400">
            AI analysis encountered an error: {ai_metadata.error}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            You can still save this clip without AI analysis.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 p-2.5 text-center">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
              Prediction
            </span>
            <span
              className={`text-sm font-bold ${
                isFoul ? "text-red-400" : "text-green-400"
              }`}
            >
              {ai_label || "N/A"}
            </span>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 p-2.5 text-center">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
              Confidence
            </span>
            <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {score != null ? `${score}%` : "N/A"}
            </span>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 p-2.5 text-center">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
              Duration
            </span>
            <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {actual_duration != null ? `${actual_duration.toFixed(1)}s` : "—"}
            </span>
          </div>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex gap-2">
        <button
          onClick={onSave}
          disabled={saving}
          className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-500 disabled:opacity-50 transition"
        >
          <Save size={14} />
          {saving ? "Saving…" : "Save as Incident"}
        </button>
        <button
          onClick={onDiscard}
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-700 px-3 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-50 transition"
        >
          <X size={14} />
          Discard
        </button>
      </div>
    </div>
  );
}
