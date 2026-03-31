/**
 * TrimReviewModal — full overlay for the trim review workflow.
 * Composes: TrimPreviewPlayer, TrimTimeline, TrimSelectionInfo, TrimAnalysisResultCard.
 */
import { useRef, useCallback, useState } from "react";
import { X, Scissors, Loader2, Play } from "lucide-react";
import TrimPreviewPlayer from "./TrimPreviewPlayer";
import TrimTimeline from "./TrimTimeline";
import TrimSelectionInfo from "./TrimSelectionInfo";
import TrimAnalysisResultCard from "./TrimAnalysisResultCard";
import ReviewActionPanel from "./ReviewActionPanel";

export default function TrimReviewModal({
  open,
  onClose,
  contextLoading,
  contextError,
  contextVideoUrl,
  sessionRecordingUrl,
  selection,
  analysis,
  onRunAnalysis,
  onSaveAsIncident,
  onDurationReady,
  onIncidentUpdate,
}) {
  const playerRef = useRef(null);
  const [triggerReason, setTriggerReason] = useState("");
  const [saved, setSaved] = useState(false);
  const [savedIncident, setSavedIncident] = useState(null);

  // Determine the actual video src
  const videoSrc =
    contextVideoUrl === "__use_session_recording__"
      ? sessionRecordingUrl
      : contextVideoUrl;

  // Use real context duration from selection (set by player → hook → selection)
  const contextDuration = selection.contextDuration;

  const handlePreviewRange = useCallback(() => {
    playerRef.current?.previewRange?.();
  }, []);

  const handleAnalyze = useCallback(async () => {
    await onRunAnalysis();
  }, [onRunAnalysis]);

  const handleSave = useCallback(async () => {
    const incident = await onSaveAsIncident(triggerReason);
    if (incident) {
      setSaved(true);
      setSavedIncident(incident);
    }
  }, [onSaveAsIncident, triggerReason]);

  const handleDiscard = useCallback(() => {
    analysis.reset();
  }, [analysis]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl max-h-[92vh] mx-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-6 py-4">
          <div className="flex items-center gap-3">
            <Scissors size={18} className="text-purple-400" />
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Trim Review</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          {/* Loading state */}
          {contextLoading && (
            <div className="flex flex-col items-center py-16 gap-3">
              <Loader2 size={28} className="text-purple-400 animate-spin" />
              <p className="text-sm text-slate-500 dark:text-slate-400">Loading context video…</p>
            </div>
          )}

          {/* Error state */}
          {contextError && (
            <div className="rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 p-4 text-center">
              <p className="text-sm text-red-500 dark:text-red-400">{contextError}</p>
            </div>
          )}

          {/* No video source available */}
          {!contextLoading && !contextError && !videoSrc && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 p-4 text-center">
              <p className="text-sm text-amber-600 dark:text-amber-400">
                No video source available for trim review.
              </p>
            </div>
          )}

          {/* Main content (when loaded) */}
          {!contextLoading && !contextError && videoSrc && (
            <>
              {/* Video preview — key forces full remount on src change */}
              <TrimPreviewPlayer
                key={videoSrc}
                ref={playerRef}
                src={videoSrc}
                trimStart={selection.trimStart}
                trimEnd={selection.trimEnd}
                onDurationReady={onDurationReady}
              />

              {/* Waiting for video metadata */}
              {!contextDuration && (
                <p className="text-xs text-slate-500 text-center">
                  Loading video metadata…
                </p>
              )}

              {/* Timeline + controls (only after duration is known) */}
              {contextDuration > 0 && (
                <>
                  {/* Timeline */}
                  <TrimTimeline
                    contextDuration={contextDuration}
                    trimStart={selection.trimStart}
                    trimEnd={selection.trimEnd}
                    onTrimStartChange={selection.setTrimStart}
                    onTrimEndChange={selection.setTrimEnd}
                    minDuration={selection.minDuration}
                    maxDuration={selection.maxDuration}
                  />

                  {/* Selection info */}
                  <TrimSelectionInfo
                    trimStart={selection.trimStart}
                    trimEnd={selection.trimEnd}
                    duration={selection.duration}
                    isValid={selection.isValid}
                    validationError={selection.validationError}
                    minDuration={selection.minDuration}
                    maxDuration={selection.maxDuration}
                  />

                  {/* Preview selected range */}
                  <button
                    onClick={handlePreviewRange}
                    disabled={!selection.isValid}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    <Play size={14} />
                    Preview Selected Range
                  </button>

                  {/* Analyze button (only shown before analysis runs) */}
                  {!analysis.result && (
                    <button
                      onClick={handleAnalyze}
                      disabled={!selection.isValid || analysis.analyzing}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition"
                    >
                      {analysis.analyzing ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          Analyzing…
                        </>
                      ) : (
                        <>
                          <Scissors size={16} />
                          Analyze Selected Range
                        </>
                      )}
                    </button>
                  )}
                </>
              )}

              {/* Analysis error */}
              {analysis.error && !analysis.result && (
                <div className="rounded-lg border border-red-800/50 bg-red-900/20 p-3 text-center">
                  <p className="text-xs text-red-400">{analysis.error}</p>
                </div>
              )}

              {/* Analysis result card */}
              {analysis.result && !saved && (
                <>
                  <TrimAnalysisResultCard
                    result={analysis.result}
                    saving={analysis.saving}
                    onSave={handleSave}
                    onDiscard={handleDiscard}
                  />

                  {/* Optional trigger reason */}
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">
                      Note (optional)
                    </label>
                    <input
                      type="text"
                      value={triggerReason}
                      onChange={(e) => setTriggerReason(e.target.value)}
                      placeholder="e.g. Potential foul on #7"
                      maxLength={200}
                      className="w-full rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-purple-500 transition"
                    />
                  </div>
                </>
              )}

              {/* Saved — show review actions */}
              {saved && savedIncident && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-green-200 dark:border-green-800/50 bg-green-50 dark:bg-green-900/20 p-3 text-center">
                    <p className="text-sm font-medium text-green-600 dark:text-green-400">
                      Saved as incident — now set your verdict:
                    </p>
                  </div>
                  <ReviewActionPanel
                    incident={savedIncident}
                    onUpdate={() => {
                      onIncidentUpdate?.();
                      onClose();
                    }}
                  />
                  <button
                    onClick={onClose}
                    className="w-full text-xs text-slate-400 hover:text-slate-300 transition py-1"
                  >
                    Skip — review later
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
