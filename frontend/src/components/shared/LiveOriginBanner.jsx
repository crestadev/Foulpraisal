/**
 * LiveOriginBanner — embedded banner inside OverviewTab for live-source matches.
 * Links to the live session workspace / post-live review.
 */
import { useNavigate } from "react-router-dom";
import { Radio, Eye, Play } from "lucide-react";

export default function LiveOriginBanner({ match, liveContext, onMatchReload }) {
  const navigate = useNavigate();
  if (!liveContext?.session_id) return null;

  const isRunning = match.status === "live";

  return (
    <div className={`flex items-center justify-between rounded-xl border px-5 py-3 ${
      isRunning
        ? "border-rose-200 bg-rose-50 dark:border-rose-800/50 dark:bg-rose-900/20"
        : "border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-900/20"
    }`}>
      <div className="flex items-center gap-3">
        <div className={`rounded-lg p-2 ${isRunning ? "bg-rose-100 dark:bg-rose-900/40" : "bg-emerald-100 dark:bg-emerald-900/40"}`}>
          <Radio size={16} className={isRunning ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"} />
        </div>
        <div>
          <p className={`text-sm font-semibold ${
            isRunning ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"
          }`}>
            {isRunning ? "Live Session In Progress" : "Live Session Ended"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {liveContext.total_incidents ?? 0} incident{liveContext.total_incidents !== 1 ? "s" : ""}
            {liveContext.total_events > 0 && ` · ${liveContext.total_events} events`}
            {liveContext.started_at && ` · Started ${new Date(liveContext.started_at).toLocaleString()}`}
          </p>
        </div>
      </div>
      <button
        onClick={() => navigate(`/app/live-mode/session/${liveContext.session_id}`)}
        className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition ${
          isRunning ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"
        }`}
      >
        {isRunning ? <><Play size={13} /> Open Session</> : <><Eye size={13} /> Post-Live Review</>}
      </button>
    </div>
  );
}
