/**
 * AIEvidenceCard — displays honest AI prediction evidence for an incident.
 * Shows: prediction badge, probability bar, offset, clip window, model type.
 * Clearly labels clip-level confidence and never fakes spatial detection.
 *
 * Handles:
 *  - foul / no_foul: normal prediction with probability bar
 *  - invalid_scene: clip failed football scene validation (OOD / non-football)
 *  - error: AI inference failed
 */
import { Brain, AlertTriangle, Info, ShieldOff, AlertCircle } from "lucide-react";

const fmt = (s) => {
  if (s == null) return "—";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
};

export default function AIEvidenceCard({ incident }) {
  if (!incident) return null;

  const {
    ai_label,
    ai_score,
    ai_anchor_seconds,
    ai_explanation_type,
    ai_metadata,
    offset_seconds,
    pre_trigger_seconds,
    post_trigger_seconds,
    clip_processing_mode,
    processing_warning,
  } = incident;

  const hasAI = !!ai_label && ai_label !== "error" && ai_label !== "invalid_scene";
  const aiFailed =
    ai_label === "error" ||
    (!ai_label && processing_warning?.toLowerCase().includes("ai inference failed"));
  const isInvalidScene = ai_label === "invalid_scene";
  const prob = ai_score != null ? ai_score : null;
  const probPct = prob != null ? Math.round(prob * 100) : null;
  const isFoul = ai_label === "foul";
  const preSec = pre_trigger_seconds ?? 8;
  const postSec = post_trigger_seconds ?? 2;
  const isFallback = clip_processing_mode === "raw_fallback";
  const isDegraded = isFallback;
  const isExtracted = clip_processing_mode === "extracted";
  const explanationType = ai_explanation_type || "clip_level";
  const threshold = ai_metadata?.threshold ?? 0.5;
  const confidenceFlags = ai_metadata?.confidence_flags || [];
  const sceneValidation = ai_metadata?.scene_validation;
  const rejectionReason = ai_metadata?.rejection_reason;

  // No AI data at all and no failure — inference hasn't run yet
  if (!hasAI && !aiFailed && !isInvalidScene) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-700/60 bg-slate-50 dark:bg-slate-800/80">
        <Brain size={14} className="text-purple-400" />
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">AI Evidence</span>
        <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500 uppercase tracking-wide">
          {explanationType === "clip_level"
            ? "Clip-level classifier"
            : explanationType}
        </span>
      </div>

      <div className="p-3 space-y-3">
        {/* AI Failed state */}
        {aiFailed && (
          <div className="flex items-start gap-2 text-red-400">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-medium">AI inference failed</p>
              <p className="text-[11px] text-red-400/70 mt-0.5">
                {processing_warning || "The model could not process this clip."}
              </p>
            </div>
          </div>
        )}

        {/* Invalid Scene — non-football / OOD clip */}
        {isInvalidScene && (
          <div className="space-y-2.5">
            <div className="flex items-start gap-2 text-amber-400">
              <ShieldOff size={14} className="mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold">
                  Non-football content detected
                </p>
                <p className="text-[11px] text-amber-400/80 mt-0.5">
                  {rejectionReason || "This clip does not appear to contain valid football match footage."}
                </p>
              </div>
            </div>
            <div className="rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800/40 px-3 py-2">
              <p className="text-[11px] text-amber-300/80">
                AI foul analysis was <strong>not run</strong>. The scene validation gate
                determined this clip is unsuitable for foul detection.
                No foul probability is available.
              </p>
              {sceneValidation?.checks_passed != null && (
                <p className="text-[10px] text-amber-400/50 mt-1">
                  Scene checks: {sceneValidation.checks_passed}/{sceneValidation.checks_total} passed
                </p>
              )}
            </div>
            <div className="flex items-start gap-1.5 text-slate-500 mt-1">
              <Info size={11} className="mt-0.5 shrink-0" />
              <p className="text-[11px]">
                Manual review required. The AI cannot provide a reliable
                assessment for non-football footage.
              </p>
            </div>
          </div>
        )}

        {/* Prediction + Probability */}
        {hasAI && (
          <>
            <div className="flex items-center gap-3">
              {/* Prediction badge */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-bold uppercase tracking-wide ${
                  isFoul
                    ? "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-700/50"
                    : "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 border border-green-300 dark:border-green-700/50"
                }`}
              >
                {ai_label.replace("_", " ")}
              </span>

              {/* Probability */}
              {probPct != null && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {isFoul ? "Foul" : "No-foul"} probability:{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{probPct}%</span>
                </span>
              )}
            </div>

            {/* Probability bar */}
            {probPct != null && (
              <div className="space-y-1">
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isFoul ? "bg-red-500" : "bg-green-500"
                    }`}
                    style={{ width: `${probPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-500">
                  <span>0%</span>
                  <span className="text-slate-500 dark:text-slate-600">
                    Threshold: {Math.round(threshold * 100)}%
                  </span>
                  <span>100%</span>
                </div>
              </div>
            )}

            {/* Confidence flags */}
            {confidenceFlags.length > 0 && (
              <div className="flex items-start gap-1.5 text-amber-400/80">
                <AlertCircle size={12} className="mt-0.5 shrink-0" />
                <div className="text-[11px] space-y-0.5">
                  {confidenceFlags.includes("low_confidence") && (
                    <p>Low-confidence prediction — near the decision boundary.</p>
                  )}
                  {confidenceFlags.includes("extreme_logit") && (
                    <p>Model confidence may be unreliable for this clip.</p>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* Evidence details grid */}
        {hasAI && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {ai_anchor_seconds != null && (
              <>
                <span className="text-slate-500">Review Anchor</span>
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {fmt(ai_anchor_seconds)} in clip
                </span>
              </>
            )}
            {offset_seconds != null && (
              <>
                <span className="text-slate-500">Full Video Offset</span>
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {fmt(offset_seconds)}
                </span>
              </>
            )}
            <span className="text-slate-500">{isDegraded ? "Intended Window" : "Clip Window"}</span>
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              {preSec}s before / {postSec}s after
              {isDegraded && <span className="text-amber-400/70"> (not fully captured)</span>}
            </span>
            {ai_metadata?.num_views != null && (
              <>
                <span className="text-slate-500">Views Analyzed</span>
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {ai_metadata.num_views}
                </span>
              </>
            )}
          </div>
        )}

        {/* Degraded clip warning */}
        {hasAI && isDegraded && (
          <div className="flex items-start gap-1.5 text-amber-400/80 mt-1">
            <AlertTriangle size={11} className="mt-0.5 shrink-0" />
            <p className="text-[11px]">
              AI result may be unreliable — based on a partial clip
              {isFallback && " (raw fallback)"},
              not the full intended {preSec + postSec}s window.
            </p>
          </div>
        )}

        {/* Honesty note */}
        {hasAI && (
          <div className="flex items-start gap-1.5 text-slate-500 mt-1">
            <Info size={11} className="mt-0.5 shrink-0" />
            <p className="text-[11px]">
              Clip-level AI confidence only. This model does not provide
              spatial or frame-level detection.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
