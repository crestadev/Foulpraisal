/**
 * SessionSummaryCard — shows session metadata and Delete Session action.
 */
import { Clock, Monitor, AlertTriangle, CheckCircle, Trash2 } from "lucide-react";

function formatDuration(seconds) {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}m ${s}s`;
}

function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

export default function SessionSummaryCard({ session, eventCount, onDelete }) {
  if (!session) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 space-y-3">
      <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Session Summary</h3>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        {session.name && (
          <>
            <div className="text-slate-500">Match</div>
            <div className="text-slate-700 dark:text-slate-300 font-medium">{session.name}</div>
          </>
        )}

        <div className="text-slate-500">Source</div>
        <div className="text-slate-700 dark:text-slate-300 flex items-center gap-1">
          <Monitor size={12} /> {session.source_type}
        </div>

        <div className="text-slate-500">Started</div>
        <div className="text-slate-700 dark:text-slate-300">{formatTime(session.started_at)}</div>

        <div className="text-slate-500">Ended</div>
        <div className="text-slate-700 dark:text-slate-300">{formatTime(session.ended_at)}</div>

        <div className="text-slate-500">Duration</div>
        <div className="text-slate-700 dark:text-slate-300">
          {formatDuration(session.full_recording_duration_seconds)}
        </div>

        <div className="text-slate-500">Status</div>
        <div className="text-slate-700 dark:text-slate-300 capitalize">{session.status}</div>

        <div className="text-slate-500">Total incidents</div>
        <div className="text-slate-700 dark:text-slate-300">{session.total_incidents ?? 0}</div>

        <div className="text-slate-500">Pending</div>
        <div className="text-amber-400">{session.pending_incidents ?? 0}</div>

        <div className="text-slate-500">Reviewed</div>
        <div className="text-green-400">{session.reviewed_incidents ?? 0}</div>

        {eventCount > 0 && (
          <>
            <div className="text-slate-500">Events</div>
            <div className="text-slate-700 dark:text-slate-300">{eventCount}</div>
          </>
        )}
      </div>

      {onDelete && (
        <button
          onClick={onDelete}
          className="mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-500 dark:text-red-400 border border-red-300 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 transition w-full justify-center"
        >
          <Trash2 size={13} />
          Delete Session Permanently
        </button>
      )}
    </div>
  );
}
