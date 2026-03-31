/**
 * IncidentReviewModal — overlay for focused incident review.
 *
 * Opened when user clicks an incident in the list or timeline.
 * Contains: incident meta, mini clip player, AI evidence, review actions.
 * Supports Escape key and backdrop click to close.
 * Reusable — can later be used from live mode if needed.
 */
import { useEffect, useCallback, useState } from "react";
import { X, Clock, Video, ChevronDown, AlertTriangle, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import IncidentMiniPlayer from "./IncidentMiniPlayer";
import AIEvidenceCard from "./AIEvidenceCard";
import ReviewActionPanel from "./ReviewActionPanel";
import ProcessingProgressBar from "./ProcessingProgressBar";
import DeleteIncidentDialog from "./DeleteIncidentDialog";
import { formatOffset } from "../../utils/live/eventConfig";

export default function IncidentReviewModal({
  open,
  incident,
  sessionId,
  onClose,
  onUpdate,
  onJumpToFullVideo,
}) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showAIDetail, setShowAIDetail] = useState(false);

  // Escape key to close
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  // Lock body scroll when open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  const handleBackdropClick = useCallback(
    (e) => {
      if (e.target === e.currentTarget) onClose();
    },
    [onClose]
  );

  const handleJump = useCallback(() => {
    if (!incident || incident.offset_seconds == null) return;
    const preSec = incident.pre_trigger_seconds ?? 8;
    const jumpTime = Math.max(0, incident.offset_seconds - preSec);
    onJumpToFullVideo?.(jumpTime);
    onClose();
  }, [incident, onJumpToFullVideo, onClose]);

  const handleDeleteConfirm = useCallback(async () => {
    setShowDeleteDialog(false);
    const liveApi = await import("../../api/live");
    try {
      await liveApi.deleteIncident(incident.id);
      onUpdate?.();
      onClose();
    } catch {
      // parent handles
    }
  }, [incident, onUpdate, onClose]);

  if (!open || !incident) return null;

  const preSec = incident.pre_trigger_seconds ?? 8;
  const postSec = incident.post_trigger_seconds ?? 2;
  const intendedDur = incident.intended_clip_duration_seconds ?? (preSec + postSec);
  const actualDur = incident.actual_clip_duration_seconds;
  const isFallback = incident.clip_processing_mode === "raw_fallback";
  const isDegraded = isFallback;
  const isExtracted = incident.clip_processing_mode === "extracted";
  const hasClip = !!incident.clip_url;
  const isReviewable = ["ready_for_review", "reviewed", "dismissed"].includes(incident.status);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 dark:bg-black/80 backdrop-blur-sm overflow-y-auto py-8"
      onClick={handleBackdropClick}
    >
      <div className="relative w-full max-w-2xl mx-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[92vh]">
        {/* ── Header ──────────────────────────────────────────── */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3.5 rounded-t-2xl shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30">
              <Video size={16} className="text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-800 dark:text-slate-200 truncate">
                Incident #{incident.id}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-500">
                {incident.trigger_reason || "Manual trigger"} · @ {formatOffset(incident.offset_seconds)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {sessionId && (
              <Link
                to={`/app/live-mode/session/${sessionId}/incident/${incident.id}`}
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition"
                title="Open full review page"
              >
                <ExternalLink size={16} />
              </Link>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ── AI + Human Decision Strip ─────────────────────── */}
        {(() => {
          const aiLabel = incident.ai_label;
          const aiScore = incident.ai_score;
          const probPct = aiScore != null ? Math.round(aiScore * 100) : null;
          const isFoul = aiLabel === "foul";
          const isNoFoul = aiLabel === "no_foul";
          const isScene = aiLabel === "invalid_scene";
          const fd = incident.final_decision;
          const hasHuman = fd && fd !== "pending";

          const aiBadge = isFoul
            ? { text: "Foul", cls: "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50" }
            : isNoFoul
            ? { text: "No Foul", cls: "bg-green-100 dark:bg-green-900/40 text-green-600 dark:text-green-400 border-green-200 dark:border-green-800/50" }
            : isScene
            ? { text: "Scene Rejected", cls: "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/50" }
            : null;

          return (
            <div className="shrink-0 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-3 px-5 py-2.5 bg-slate-50 dark:bg-slate-800/60">
                {/* AI — clickable */}
                <button
                  onClick={() => setShowAIDetail((p) => !p)}
                  className="flex items-center gap-2 flex-1 min-w-0 group"
                >
                  <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider shrink-0">AI</span>
                  {aiBadge ? (
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase border ${aiBadge.cls}`}>
                      {aiBadge.text}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">Not run</span>
                  )}
                  {probPct != null && (
                    <span className={`text-xs font-bold tabular-nums ${isFoul ? "text-red-500 dark:text-red-400" : "text-green-500 dark:text-green-400"}`}>
                      {probPct}%
                    </span>
                  )}
                  <ChevronDown
                    size={12}
                    className={`text-slate-400 transition-transform ${showAIDetail ? "rotate-180" : ""}`}
                  />
                </button>

                {/* Divider */}
                <div className="w-px h-5 bg-slate-200 dark:bg-slate-700" />

                {/* Human decision */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Human</span>
                  {hasHuman ? (
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase border ${
                      fd === "foul" ? "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50"
                      : fd === "no_foul" ? "bg-green-100 dark:bg-green-900/40 text-green-600 dark:text-green-400 border-green-200 dark:border-green-800/50"
                      : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-600"
                    }`}>
                      {fd.replace("_", " ")}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">Pending</span>
                  )}
                </div>
              </div>

              {/* AI Evidence detail (toggled) */}
              {showAIDetail && (
                <div className="px-5 pb-3 bg-slate-50 dark:bg-slate-800/60">
                  <AIEvidenceCard incident={incident} />
                </div>
              )}
            </div>
          );
        })()}

        {/* ── Video section (fixed, not scrollable) ───────────── */}
        <div className="shrink-0 border-b border-slate-200 dark:border-slate-700">
          {/* Processing progress */}
          <ProcessingProgressBar incident={incident} />

          {/* Degraded clip warning */}
          {isDegraded && (
            <div className="mx-5 mt-3 rounded-lg border border-amber-300 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 flex gap-2">
              <AlertTriangle size={14} className="text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                {isFallback ? "Fallback preview" : "Partial clip"} — AI may be unreliable.
              </p>
            </div>
          )}

          {/* Mini clip player */}
          {hasClip && (
            <div className="px-5 py-3">
              <IncidentMiniPlayer
                key={incident.id}
                clipUrl={incident.clip_url}
                anchorSeconds={incident.ai_anchor_seconds}
              />
            </div>
          )}

          {/* Jump to full video */}
          {incident.offset_seconds != null && (
            <div className="px-5 pb-3">
              <button
                onClick={handleJump}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-300 transition text-center"
              >
                Jump to {formatOffset(Math.max(0, incident.offset_seconds - preSec))} in full video
              </button>
            </div>
          )}
        </div>

        {/* ── Scrollable details ──────────────────────────────── */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4 min-h-0">
          {/* Review actions */}
          {isReviewable && (
            <ReviewActionPanel
              incident={incident}
              onUpdate={onUpdate}
              onDelete={() => setShowDeleteDialog(true)}
            />
          )}

          {/* Delete button when not reviewable */}
          {!isReviewable && (
            <button
              onClick={() => setShowDeleteDialog(true)}
              className="w-full rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs font-medium text-red-500 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition text-center"
            >
              Delete Incident
            </button>
          )}

          {/* Meta grid (bottom — scroll to see) */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 px-3.5 py-2.5 text-xs mt-2">
            <span className="text-slate-500">Type</span>
            <span className="text-slate-700 dark:text-slate-300 capitalize">{incident.trigger_type}</span>

            {incident.offset_seconds != null && (
              <>
                <span className="text-slate-500">Session Time</span>
                <span className="text-slate-700 dark:text-slate-300">{formatOffset(incident.offset_seconds)}</span>
              </>
            )}

            <span className="text-slate-500">{isDegraded ? "Intended Window" : "Window"}</span>
            <span className="text-slate-700 dark:text-slate-300">
              {preSec}s before / {postSec}s after ({intendedDur}s)
            </span>

            {actualDur != null && (
              <>
                <span className="text-slate-500">Actual Clip</span>
                <span className={`text-slate-700 dark:text-slate-300 ${isDegraded ? "text-amber-600 dark:text-amber-400" : ""}`}>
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
        </div>
      </div>

      <DeleteIncidentDialog
        open={showDeleteDialog}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
