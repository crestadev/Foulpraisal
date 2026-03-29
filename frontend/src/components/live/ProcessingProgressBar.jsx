/**
 * ProcessingProgressBar — shows staged progress for an incident.
 */
export default function ProcessingProgressBar({ incident }) {
  if (!incident) return null;

  const { status, processing_stage, progress_percent, processing_error } = incident;

  if (status === "ready_for_review" || status === "reviewed" || status === "dismissed") {
    return null;
  }

  if (status === "failed") {
    return (
      <div className="rounded-lg border border-red-300 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs text-red-500 dark:text-red-400">
        Failed: {processing_error || "Unknown error"}
      </div>
    );
  }

  const stageLabels = {
    uploading: "Receiving recording…",
    locating_recording: "Locating recording…",
    extracting_clip: "Extracting clip…",
    validating_clip: "Validating clip…",
    running_inference: "Running AI inference…",
    finalizing: "Finalizing…",
  };

  const label = stageLabels[processing_stage] || processing_stage || "Processing…";
  const pct = Math.min(Math.max(progress_percent || 0, 0), 100);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>{label}</span>
        <span>{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div
          className="h-full rounded-full bg-blue-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
