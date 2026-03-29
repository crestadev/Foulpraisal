/**
 * TrimSelectionInfo — displays current trim selection + validation status.
 */
export default function TrimSelectionInfo({
  trimStart,
  trimEnd,
  duration,
  isValid,
  validationError,
  minDuration,
  maxDuration,
}) {
  const fmt = (s) => (s != null ? s.toFixed(1) : "—");

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
        <span>Trim Selection</span>
        <span className="text-slate-500">
          {minDuration}s – {maxDuration}s allowed
        </span>
      </div>
      <div className="flex items-center gap-4 text-sm">
        <div className="flex flex-col items-center">
          <span className="text-slate-500 text-[10px] uppercase tracking-wider">Start</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">{fmt(trimStart)}s</span>
        </div>
        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
        <div className="flex flex-col items-center">
          <span className="text-slate-500 text-[10px] uppercase tracking-wider">Duration</span>
          <span
            className={`font-mono font-semibold ${
              isValid ? "text-green-400" : "text-amber-400"
            }`}
          >
            {fmt(duration)}s
          </span>
        </div>
        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
        <div className="flex flex-col items-center">
          <span className="text-slate-500 text-[10px] uppercase tracking-wider">End</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">{fmt(trimEnd)}s</span>
        </div>
      </div>
      {validationError && (
        <p className="mt-1.5 text-xs text-amber-400">{validationError}</p>
      )}
    </div>
  );
}
