import { useState } from "react";
import { CheckCircle, XCircle, Trash2, AlertTriangle } from "lucide-react";
import * as liveApi from "../../api/live";
import ProcessingProgressBar from "./ProcessingProgressBar";
import DeleteIncidentDialog from "./DeleteIncidentDialog";
import AIEvidenceCard from "./AIEvidenceCard";
import IncidentMiniPlayer from "./IncidentMiniPlayer";

/**
 * Detail panel for a single incident.
 *
 * mode = "live"      → compact: no review actions, no full-video jump
 * mode = "post_live" → full: review actions, notes, full-video jump
 *
 * Layout order:
 *  1. Header + delete
 *  2. Meta grid (type, time, window, status)
 *  3. Processing progress (if processing)
 *  4. Fallback warning (if raw fallback)
 *  5. Jump to full video button          (post_live only)
 *  6. Incident mini clip player
 *  7. AI Evidence Card
 *  8. Human decision (if already reviewed)
 *  9. Review note textarea               (post_live only)
 * 10. Foul / No Foul / Dismiss buttons   (post_live only)
 */
export default function IncidentDetailPanel({
  incident,
  onUpdate,
  onJumpToFullVideo,
  mode = "post_live",
}) {
  const [reviewNote, setReviewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  if (!incident) {
    return (
      <div className="flex items-center justify-center h-full text-slate-500 text-sm">
        Select an incident to view details.
      </div>
    );
  }

  const isPostLive = mode === "post_live";
  const isReviewable = isPostLive && ["ready_for_review", "reviewed", "dismissed"].includes(incident.status);
  const isReReview = incident.status === "reviewed" || incident.status === "dismissed";
  const hasClip = !!incident.clip_url;
  const isExtracted = incident.clip_processing_mode === "extracted";
  const isFallback = incident.clip_processing_mode === "raw_fallback";
  const isDegraded = isFallback;
  const preSec = incident.pre_trigger_seconds ?? 8;
  const postSec = incident.post_trigger_seconds ?? 2;
  const intendedDur = incident.intended_clip_duration_seconds ?? (preSec + postSec);
  const actualDur = incident.actual_clip_duration_seconds;

  const offsetSec = incident.offset_seconds;
  const jumpTime = offsetSec != null ? Math.max(0, offsetSec - preSec) : null;
  const fmtTime = (s) => {
    if (s == null) return "—";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, "0")}`;
  };

  const handleReview = async (decision) => {
    setSubmitting(true);
    try {
      await liveApi.reviewIncident(incident.id, {
        decision,
        review_note: reviewNote,
      });
      onUpdate?.();
    } catch {
      // errors shown via parent
    } finally {
      setSubmitting(false);
    }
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
        <h3 className="text-sm font-semibold text-slate-200">
          Incident #{incident.id}
        </h3>
        <button
          onClick={() => setShowDeleteDialog(true)}
          className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-900/20 transition"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {/* ── 2. Meta grid ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs">
        <span className="text-slate-500">Type</span>
        <span className="text-slate-300 capitalize">{incident.trigger_type}</span>

        {offsetSec != null && (
          <>
            <span className="text-slate-500">Session Time</span>
            <span className="text-slate-300">{fmtTime(offsetSec)}</span>
          </>
        )}

        <span className="text-slate-500">{isDegraded ? "Intended Window" : "Window"}</span>
        <span className="text-slate-300">
          {preSec}s before / {postSec}s after ({intendedDur}s)
        </span>

        {actualDur != null && (
          <>
            <span className="text-slate-500">Actual Clip</span>
            <span className={`text-slate-300 ${isDegraded ? "text-amber-400" : ""}`}>
              {actualDur.toFixed(1)}s
              {isExtracted && " (extracted)"}
              {isFallback && " (raw fallback)"}
            </span>
          </>
        )}

        <span className="text-slate-500">Status</span>
        <span className="text-slate-300 capitalize">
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

      {/* ── 5. Jump to full video (post-live only) ───────────── */}
      {isPostLive && jumpTime != null && (
        <button
          onClick={() => onJumpToFullVideo?.(jumpTime)}
          className="w-full rounded-lg border border-slate-600 bg-slate-800/60 px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-blue-300 transition text-center"
        >
          Jump to {fmtTime(jumpTime)} in full video
        </button>
      )}

      {/* ── 6. Incident mini clip player ──────────────────────── */}
      {hasClip && (
        <IncidentMiniPlayer
          key={incident.id}
          clipUrl={incident.clip_url}
          anchorSeconds={incident.ai_anchor_seconds}
        />
      )}

      {/* ── 7. AI Evidence Card ───────────────────────────────── */}
      <AIEvidenceCard incident={incident} />

      {/* ── 8. Human decision (if reviewed, post-live only) ───── */}
      {isPostLive && incident.final_decision && incident.final_decision !== "pending" && (
        <div className="rounded-lg border border-slate-700 bg-slate-800/60 p-3">
          <p className="text-xs font-medium text-slate-400 mb-1">Human Decision</p>
          <p className={`text-sm font-bold capitalize ${
            incident.final_decision === "foul" ? "text-red-400"
            : incident.final_decision === "no_foul" ? "text-green-400"
            : "text-slate-400"
          }`}>
            {incident.final_decision.replace("_", " ")}
          </p>
          {incident.review_note && (
            <p className="mt-1 text-xs text-slate-500">{incident.review_note}</p>
          )}
        </div>
      )}

      {/* ── 9–10. Review controls ─────────────────────────────── */}
      {isReviewable && (
        <div className="space-y-3 border-t border-slate-700 pt-3">
          {isReReview && (
            <p className="text-xs font-medium text-amber-400">
              Change Decision (currently: {incident.final_decision?.replace("_", " ") || incident.status})
            </p>
          )}
          <textarea
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Optional review note…"
            rows={2}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              onClick={() => handleReview("foul")}
              disabled={submitting}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 transition disabled:opacity-50"
            >
              <XCircle size={15} /> Foul
            </button>
            <button
              onClick={() => handleReview("no_foul")}
              disabled={submitting}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-500 transition disabled:opacity-50"
            >
              <CheckCircle size={15} /> No Foul
            </button>
            <button
              onClick={() => handleReview("dismissed")}
              disabled={submitting}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-600 px-3 py-2 text-sm font-medium text-slate-400 hover:bg-slate-800 transition disabled:opacity-50"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <DeleteIncidentDialog
        open={showDeleteDialog}
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
