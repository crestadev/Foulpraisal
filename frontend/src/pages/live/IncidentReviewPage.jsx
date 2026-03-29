/**
 * IncidentReviewPage — dedicated full-page review workspace for a single incident.
 * Route: /live-mode/session/:sessionId/incident/:incidentId
 */
import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft, ChevronLeft, ChevronRight, Video, Clock, AlertTriangle, Trash2,
} from "lucide-react";
import IncidentMiniPlayer from "../../components/live/IncidentMiniPlayer";
import AIEvidenceCard from "../../components/live/AIEvidenceCard";
import ReviewActionPanel from "../../components/live/ReviewActionPanel";
import ProcessingProgressBar from "../../components/live/ProcessingProgressBar";
import DeleteIncidentDialog from "../../components/live/DeleteIncidentDialog";
import { VerdictBadge } from "../../components/live/IncidentList";
import * as liveApi from "../../api/live";

const fmtTime = (s) => {
  if (s == null) return "—";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

export default function IncidentReviewPage() {
  const { sessionId, incidentId } = useParams();
  const navigate = useNavigate();

  const [incident, setIncident] = useState(null);
  const [allIncidents, setAllIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showDelete, setShowDelete] = useState(false);

  // Load incident + session incidents (for prev/next navigation)
  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [incRes, listRes] = await Promise.all([
          liveApi.getIncident(incidentId),
          liveApi.getSessionIncidents(sessionId),
        ]);
        setIncident(incRes.data);
        setAllIncidents(listRes.data);
      } catch (err) {
        setError(err.response?.data?.detail || "Failed to load incident.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [sessionId, incidentId]);

  const handleRefresh = useCallback(async () => {
    try {
      const { data } = await liveApi.getIncident(incidentId);
      setIncident(data);
    } catch {}
  }, [incidentId]);

  // Prev / Next navigation
  const currentIdx = allIncidents.findIndex((i) => String(i.id) === String(incidentId));
  const prevIncident = currentIdx > 0 ? allIncidents[currentIdx - 1] : null;
  const nextIncident = currentIdx >= 0 && currentIdx < allIncidents.length - 1 ? allIncidents[currentIdx + 1] : null;

  const goTo = (inc) => navigate(`/live-mode/session/${sessionId}/incident/${inc.id}`, { replace: true });

  const handleDelete = useCallback(async () => {
    setShowDelete(false);
    try {
      await liveApi.deleteIncident(incidentId);
      // Navigate to next or previous, or back to session
      if (nextIncident) goTo(nextIncident);
      else if (prevIncident) goTo(prevIncident);
      else navigate(`/live-mode/session/${sessionId}`);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidentId, nextIncident, prevIncident, sessionId, navigate]);

  // Auto-refresh while processing
  useEffect(() => {
    if (!incident) return;
    const terminal = ["ready_for_review", "reviewed", "dismissed", "failed"];
    if (terminal.includes(incident.status)) return;
    const id = setInterval(handleRefresh, 2000);
    return () => clearInterval(id);
  }, [incident, handleRefresh]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-red-500 dark:text-red-400">{error || "Incident not found."}</p>
        <Link
          to={`/live-mode/session/${sessionId}`}
          className="mt-4 inline-flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 hover:underline"
        >
          <ArrowLeft size={14} /> Back to session
        </Link>
      </div>
    );
  }

  const preSec = incident.pre_trigger_seconds ?? 8;
  const postSec = incident.post_trigger_seconds ?? 2;
  const intendedDur = incident.intended_clip_duration_seconds ?? (preSec + postSec);
  const actualDur = incident.actual_clip_duration_seconds;
  const isFallback = incident.clip_processing_mode === "raw_fallback";
  const isExtracted = incident.clip_processing_mode === "extracted";
  const hasClip = !!incident.clip_url;
  const isReviewable = ["ready_for_review", "reviewed", "dismissed"].includes(incident.status);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      {/* Breadcrumb + nav */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={`/live-mode/session/${sessionId}`}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-800 dark:text-slate-200">
              Incident #{incident.id}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {incident.trigger_reason || "Manual trigger"} · @ {fmtTime(incident.offset_seconds)}
            </p>
          </div>
        </div>

        {/* Prev / Next */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => prevIncident && goTo(prevIncident)}
            disabled={!prevIncident}
            className="rounded-lg p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 transition"
            title="Previous incident"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {currentIdx >= 0 ? `${currentIdx + 1} / ${allIncidents.length}` : "—"}
          </span>
          <button
            onClick={() => nextIncident && goTo(nextIncident)}
            disabled={!nextIncident}
            className="rounded-lg p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 transition"
            title="Next incident"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* ── Left column: video + AI evidence ── */}
        <div className="lg:col-span-3 flex flex-col gap-4">
          {/* Clip player */}
          {hasClip ? (
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black">
              <IncidentMiniPlayer
                key={incident.id}
                clipUrl={incident.clip_url}
                anchorSeconds={incident.ai_anchor_seconds}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex flex-col items-center justify-center py-16 gap-2">
              <Video size={32} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-400">No clip available</p>
            </div>
          )}

          {/* Processing progress */}
          <ProcessingProgressBar incident={incident} />

          {/* Degraded clip warning */}
          {isFallback && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2.5 flex gap-2">
              <AlertTriangle size={16} className="text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Fallback preview only</p>
                <p className="text-[11px] text-amber-600/80 dark:text-amber-400/80 mt-0.5">
                  The full {intendedDur}s window could not be extracted.
                  {actualDur != null && ` Current clip: ${actualDur.toFixed(1)}s.`}{" "}
                  AI results may be unreliable.
                </p>
              </div>
            </div>
          )}

          {/* AI Evidence */}
          <AIEvidenceCard incident={incident} />
        </div>

        {/* ── Right column: meta + review actions ── */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          {/* Verdict + status strip */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 flex items-center gap-3">
            <VerdictBadge incident={incident} size="lg" />
            {incident.ai_score != null && (
              <span className={`text-lg font-mono font-bold tabular-nums ${
                incident.ai_label === "foul" ? "text-red-500 dark:text-red-400"
                : incident.ai_label === "no_foul" ? "text-emerald-500 dark:text-emerald-400"
                : "text-slate-500"
              }`}>
                {Math.round(incident.ai_score * 100)}%
              </span>
            )}
            <span className="flex-1" />
            <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
              {incident.status.replace(/_/g, " ")}
            </span>
          </div>

          {/* Meta grid */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">Details</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <span className="text-slate-500">Type</span>
              <span className="text-slate-700 dark:text-slate-300 capitalize">{incident.trigger_type}</span>

              {incident.offset_seconds != null && (
                <>
                  <span className="text-slate-500">Session Time</span>
                  <span className="text-slate-700 dark:text-slate-300">{fmtTime(incident.offset_seconds)}</span>
                </>
              )}

              <span className="text-slate-500">Window</span>
              <span className="text-slate-700 dark:text-slate-300">
                {preSec}s before / {postSec}s after ({intendedDur}s)
              </span>

              {actualDur != null && (
                <>
                  <span className="text-slate-500">Actual Clip</span>
                  <span className={`text-slate-700 dark:text-slate-300 ${isFallback ? "text-amber-600 dark:text-amber-400" : ""}`}>
                    {actualDur.toFixed(1)}s
                    {isExtracted && " (extracted)"}
                    {isFallback && " (raw fallback)"}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Human decision (if already reviewed) */}
          {incident.final_decision && incident.final_decision !== "pending" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Human Decision</p>
              <p className={`text-sm font-bold capitalize ${
                incident.final_decision === "foul" ? "text-red-500 dark:text-red-400"
                : incident.final_decision === "no_foul" ? "text-green-500 dark:text-green-400"
                : "text-slate-500 dark:text-slate-400"
              }`}>
                {incident.final_decision.replace("_", " ")}
              </p>
              {incident.review_note && (
                <p className="mt-1 text-xs text-slate-500">{incident.review_note}</p>
              )}
            </div>
          )}

          {/* Review actions */}
          {isReviewable && (
            <ReviewActionPanel
              incident={incident}
              onUpdate={handleRefresh}
              onDelete={() => setShowDelete(true)}
            />
          )}

          {/* Delete button */}
          <button
            onClick={() => setShowDelete(true)}
            className="flex items-center justify-center gap-2 rounded-xl border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-3 py-2.5 text-xs font-medium text-red-500 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition"
          >
            <Trash2 size={13} />
            Delete Incident
          </button>
        </div>
      </div>

      <DeleteIncidentDialog
        open={showDelete}
        onConfirm={handleDelete}
        onCancel={() => setShowDelete(false)}
      />
    </div>
  );
}
