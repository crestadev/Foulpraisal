/**
 * IncidentList — verdict-first incident feed.
 *
 * Each row shows verdict badge, confidence, timestamp in a clean card.
 * Clicking opens the IncidentReviewModal overlay (both live & post-live).
 */
import { Loader2 } from "lucide-react";
import ProcessingProgressBar from "./ProcessingProgressBar";

const PROCESSING = new Set([
  "captured", "uploading", "assembling_clip",
  "transcoding", "running_inference", "finalizing",
]);

const fmtTime = (s) => {
  if (s == null) return "—";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

/* ── Verdict Badge ──────────────────────────────────────────────── */

export function VerdictBadge({ incident, size = "sm" }) {
  const { ai_label, status, final_decision } = incident;
  const base =
    size === "sm"
      ? "rounded px-2 py-0.5 text-[11px] font-bold uppercase leading-none whitespace-nowrap"
      : "rounded-md px-3 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap";

  if (final_decision === "foul")
    return <span className={`${base} bg-red-600 text-white`}>Foul</span>;
  if (final_decision === "no_foul")
    return <span className={`${base} bg-emerald-600 text-white`}>No Foul</span>;
  if (final_decision === "dismissed")
    return <span className={`${base} bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-200`}>Dismissed</span>;

  if (ai_label === "foul")
    return <span className={`${base} bg-red-600 text-white`}>Foul</span>;
  if (ai_label === "no_foul")
    return <span className={`${base} bg-emerald-600 text-white`}>No Foul</span>;
  if (ai_label === "invalid_scene")
    return <span className={`${base} bg-amber-500 text-white`}>Review</span>;
  if (ai_label === "error")
    return <span className={`${base} bg-red-900/80 text-red-300`}>Error</span>;

  if (PROCESSING.has(status)) return null;
  if (status === "failed")
    return <span className={`${base} bg-red-900/80 text-red-300`}>Failed</span>;

  return null;
}

/* ── Status Dot ─────────────────────────────────────────────────── */

function StatusDot({ status }) {
  if (PROCESSING.has(status))
    return <Loader2 size={11} className="animate-spin text-blue-400 shrink-0" />;
  const c =
    {
      ready_for_review: "bg-amber-400",
      reviewed: "bg-emerald-400",
      dismissed: "bg-slate-500",
      failed: "bg-red-400",
    }[status] || "bg-slate-600";
  return <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c}`} />;
}

/* ── Main List ──────────────────────────────────────────────────── */

export default function IncidentList({
  incidents,
  selectedId,
  onSelect,
  mode = "post-live",
}) {
  if (!incidents?.length) {
    return (
      <div className="flex items-center justify-center py-6 text-sm text-slate-500">
        No incidents flagged yet.
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {incidents.map((inc) => {
        const isSelected = inc.id === selectedId;
        const prob =
          inc.ai_score != null ? Math.round(inc.ai_score * 100) : null;
        const isFoul = inc.ai_label === "foul";
        const isNoFoul = inc.ai_label === "no_foul";
        const isProcessing = PROCESSING.has(inc.status);

        return (
          <button
            key={inc.id}
            onClick={() => onSelect(inc)}
            className={`w-full rounded-xl text-left transition-all ${
              isSelected
                ? "bg-blue-50 dark:bg-blue-900/20 ring-1 ring-blue-500/40"
                : "bg-white dark:bg-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-700/40"
            } border border-slate-200 dark:border-slate-700/50 p-3`}
          >
            {/* Top row: verdict + id + time */}
            <div className="flex items-center gap-2">
              <StatusDot status={inc.status} />
              <VerdictBadge incident={inc} />

              {prob != null && (
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    isFoul
                      ? "text-red-500 dark:text-red-400"
                      : isNoFoul
                        ? "text-emerald-500 dark:text-emerald-400"
                        : "text-slate-400"
                  }`}
                >
                  {prob}%
                </span>
              )}

              <span className="flex-1" />

              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                {fmtTime(inc.offset_seconds)}
              </span>
            </div>

            {/* Bottom row: trigger reason */}
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1.5 pl-4">
              #{inc.id} · {inc.trigger_reason || "Manual trigger"}
            </p>

            {/* Processing bar inside card */}
            {isProcessing && (
              <div className="mt-2">
                <ProcessingProgressBar incident={inc} compact />
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
