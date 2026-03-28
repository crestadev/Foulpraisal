/**
 * IncidentList — list of incidents with selection support.
 */
import { Clock, CheckCircle, XCircle, AlertTriangle, Loader2 } from "lucide-react";

const statusIcon = {
  captured: <Loader2 size={14} className="animate-spin text-blue-400" />,
  uploading: <Loader2 size={14} className="animate-spin text-blue-400" />,
  assembling_clip: <Loader2 size={14} className="animate-spin text-blue-400" />,
  transcoding: <Loader2 size={14} className="animate-spin text-yellow-400" />,
  running_inference: <Loader2 size={14} className="animate-spin text-purple-400" />,
  finalizing: <Loader2 size={14} className="animate-spin text-green-400" />,
  ready_for_review: <Clock size={14} className="text-amber-400" />,
  reviewed: <CheckCircle size={14} className="text-green-400" />,
  dismissed: <XCircle size={14} className="text-slate-500" />,
  failed: <AlertTriangle size={14} className="text-red-400" />,
};

export default function IncidentList({ incidents, selectedId, onSelect }) {
  if (!incidents || incidents.length === 0) {
    return (
      <div className="flex items-center justify-center py-8 text-sm text-slate-500">
        No incidents flagged yet.
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {incidents.map((inc) => {
        const isSelected = inc.id === selectedId;
        const offset = inc.offset_seconds != null ? inc.offset_seconds : 0;
        const mins = Math.floor(offset / 60);
        const secs = Math.floor(offset % 60);
        const timeLabel = `${mins}:${String(secs).padStart(2, "0")}`;

        return (
          <button
            key={inc.id}
            onClick={() => onSelect(inc)}
            className={`
              w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition
              ${
                isSelected
                  ? "bg-blue-600/20 border border-blue-500/40 text-blue-300"
                  : "hover:bg-slate-700/50 text-slate-300 border border-transparent"
              }
            `}
          >
            {statusIcon[inc.status] || <Clock size={14} className="text-slate-500" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-xs">
                {inc.trigger_reason || "Manual trigger"}
              </p>
              <p className="text-[11px] text-slate-500">@ {timeLabel}</p>
            </div>
            {inc.ai_label && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  inc.ai_label === "foul"
                    ? "bg-red-900/40 text-red-300"
                    : "bg-green-900/40 text-green-300"
                }`}
              >
                {inc.ai_label.replace("_", " ")}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
