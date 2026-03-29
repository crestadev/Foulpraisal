import { useState } from "react";
import { Trash2, AlertTriangle } from "lucide-react";
import * as liveApi from "../../api/live";
import ProcessingProgressBar from "./ProcessingProgressBar";
import DeleteIncidentDialog from "./DeleteIncidentDialog";
import AIEvidenceCard from "./AIEvidenceCard";
import IncidentMiniPlayer from "./IncidentMiniPlayer";

/**
 * IncidentDetailPanel — compact detail panel for a single incident.
 *
 * Used in LiveCaptureView (mode="live") for real-time incident monitoring.
 * Post-live review is now handled by IncidentReviewModal.
 *
 * Layout order:
 *  1. Header + delete
 *  2. Meta grid (type, time, window, status)
 *  3. Processing progress (if processing)
 *  4. Fallback warning (if raw fallback)
 *  5. Incident mini clip player
 *  6. AI Evidence Card
 */
export default function IncidentDetailPanel({
  incident,
  onUpdate,
  mode = "live",
}) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  if (!incident) {
    return (
      <div className="flex items-center justify-center h-full text-slate-400 dark:text-slate-500 text-sm">
        Select an incident to view details.
      </div>
    );
  }

  const hasClip = !!incident.clip_url;
  const isExtracted = incident.clip_processing_mode === "extracted";
  const isFallback = incident.clip_processing_mode === "raw_fallback";
  const isDegraded = isFallback;
  const preSec = incident.pre_trigger_seconds ?? 8;
  const postSec = incident.post_trigger_seconds ?? 2;
  const intendedDur = incident.intended_clip_duration_seconds ?? (preSec + postSec);
  const actualDur = incident.actual_clip_duration_seconds;

  const offsetSec = incident.offset_seconds;
  const fmtTime = (s) => {
    if (s == null) return "—";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, "0")}`;
  };

  const handleDelete = async () => {
    setShowDeleteDialog(false);
    try {
      await liveApi.deleteIncident(incident.id);
      onUpdate?.();
    } catch {
      // handled by parent
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* ── 1. Header ─────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          Incident #{incident.id}
        </h3>
        <button
          onClick={() => setShowDeleteDialog(true)}
          className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/20 transition"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {/* ── 2. Meta grid ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 px-3 py-2 text-xs">
        <span className="text-slate-500">Type</span>
        <span className="text-slate-700 dark:text-slate-300 capitalize">{incident.trigger_type}</span>

        {offsetSec != null && (
          <>
            <span className="text-slate-500">Session Time</span>
            <span className="text-slate-700 dark:text-slate-300">{fmtTime(offsetSec)}</span>
          </>
        )}

        <span className="text-slate-500">{isDegraded ? "Intended Window" : "Window"}</span>
        <span className="text-slate-700 dark:text-slate-300">
          {preSec}s before / {postSec}s after ({intendedDur}s)
        </span>

        {actualDur != null && (
          <>
            <span className="text-slate-500">Actual Clip</span>
            <span className={`text-slate-700 dark:text-slate-300 ${isDegraded ? "text-amber-500 dark:text-amber-400" : ""}`}>
              {actualDur.toFixed(1)}s
              {isExtracted && " (extracted)"}
              {isFallback && " (raw fallback)"}
            </span>
          </>
        )}

        <span className="text-slate-500">Status</span>
        <span className="text-slate-700 dark:text-slate-300 capitalize">
          {incident.status.replace(/_/g, " ")}
        </span>
      </div>

      {/* ── 3. Processing progress ────────────────────────────── */}
      <ProcessingProgressBar incident={incident} />

      {/* ── 4. Fallback / degraded clip warning ──────────────────── */}
      {isDegraded && (
        <div className="rounded-lg border border-amber-800/50 bg-amber-900/20 px-3 py-2.5 flex gap-2">
          <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-medium text-amber-300">
              {isFallback ? "Fallback preview only" : "Partial clip"}
            </p>
            <p className="text-[11px] text-amber-400/80 mt-0.5">
              The full {intendedDur}s incident window ({preSec}s before / {postSec}s after)
              could not be extracted
              {incident.processing_warning?.includes("ffmpeg")
                ? " because ffmpeg is unavailable" : ""}.
              {actualDur != null && ` Current clip: ${actualDur.toFixed(1)}s.`}
              {" "}AI results may be unreliable.
            </p>
          </div>
        </div>
      )}

      {/* ── 5. Incident mini clip player ──────────────────────── */}
      {hasClip && (
        <IncidentMiniPlayer
          key={incident.id}
          clipUrl={incident.clip_url}
          anchorSeconds={incident.ai_anchor_seconds}
        />
      )}

      {/* ── 6. AI Evidence Card ───────────────────────────────── */}
      <AIEvidenceCard incident={incident} />

      <DeleteIncidentDialog
        open={showDeleteDialog}
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
