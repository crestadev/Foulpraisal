/**
 * ReviewActionPanel — review note textarea + Foul / No Foul / Dismiss buttons.
 *
 * Extracted from IncidentDetailPanel for reuse in IncidentReviewModal.
 * Handles the review API call and communicates success via onUpdate.
 */
import { useState } from "react";
import { CheckCircle, XCircle, Trash2 } from "lucide-react";
import * as liveApi from "../../api/live";

const DECISION_LABELS = {
  foul: { text: "Foul", color: "bg-red-600", icon: XCircle },
  no_foul: { text: "No Foul", color: "bg-emerald-600", icon: CheckCircle },
  dismissed: { text: "Dismissed", color: "bg-slate-500", icon: null },
};

export default function ReviewActionPanel({ incident, onUpdate, onDelete }) {
  const [reviewNote, setReviewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedDecision, setSubmittedDecision] = useState(null);

  if (!incident) return null;

  const isReReview = incident.status === "reviewed" || incident.status === "dismissed";

  const handleReview = async (decision) => {
    setSubmitting(true);
    try {
      await liveApi.reviewIncident(incident.id, {
        decision,
        review_note: reviewNote,
      });
      setSubmittedDecision(decision);
      onUpdate?.();
    } catch {
      // errors shown via parent
    } finally {
      setSubmitting(false);
    }
  };

  // After submission — show confirmation banner
  if (submittedDecision) {
    const info = DECISION_LABELS[submittedDecision] || { text: submittedDecision, color: "bg-slate-500" };
    const Icon = info.icon;
    return (
      <div className="space-y-3 border-t border-slate-200 dark:border-slate-700 pt-3">
        <div className={`flex items-center justify-center gap-2 rounded-xl ${info.color} px-4 py-3`}>
          {Icon && <Icon size={18} className="text-white" />}
          <span className="text-sm font-bold text-white uppercase tracking-wide">
            Marked as {info.text}
          </span>
        </div>
        <button
          onClick={() => setSubmittedDecision(null)}
          className="w-full text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition py-1 text-center"
        >
          Change decision
        </button>
        {onDelete && (
          <button
            onClick={onDelete}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs font-medium text-red-500 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition"
          >
            <Trash2 size={13} /> Delete Incident
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 border-t border-slate-200 dark:border-slate-700 pt-3">
      {isReReview && (
        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
          Change Decision (currently: {incident.final_decision?.replace("_", " ") || incident.status})
        </p>
      )}
      <textarea
        value={reviewNote}
        onChange={(e) => setReviewNote(e.target.value)}
        placeholder="Optional review note…"
        rows={2}
        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:border-blue-500 focus:outline-none transition"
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
          className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
        >
          Dismiss
        </button>
      </div>
      {onDelete && (
        <button
          onClick={onDelete}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs font-medium text-red-500 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition"
        >
          <Trash2 size={13} /> Delete Incident
        </button>
      )}
    </div>
  );
}
