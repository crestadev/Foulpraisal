import { Link, useNavigate } from "react-router-dom";
import {
  Trash2,
  RefreshCw,
  Loader2,
  Film,
} from "lucide-react";
import StatusBadge from "./StatusBadge";
import MatchSourceBadge from "../shared/MatchSourceBadge";

export default function MatchCard({
  match,
  canWrite,
  onDelete,
  onRetry,
  retrying,
}) {
  const navigate = useNavigate();
  const isProcessing = match.status === "processing";
  const isFailed = match.status === "failed";
  const isCompleted = match.status === "completed";
  const job = match.latest_job;

  const dateStr = new Date(match.created_at).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const ta = match.team_assignments || [];
  const t1 = ta.find((a) => a.slot === 1);
  const t2 = ta.find((a) => a.slot === 2);
  const hasTeams = t1?.team_name || t2?.team_name;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/matches/${match.id}`)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/matches/${match.id}`); } }}
      className="group flex flex-col rounded-2xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 dark:shadow-black/20 dark:hover:shadow-black/30 min-h-[172px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400/60"
    >
      {/* Card body — flex-1 to fill remaining height */}
      <div className="flex-1 px-4 py-3.5">
        {/* Row 1: icon + title + badge */}
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-start gap-2 min-w-0">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-900/30 group-hover:text-blue-600 dark:group-hover:text-blue-400`}>
              <Film size={16} />
            </div>
            <div className="min-w-0">
              <p className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 leading-tight">
                {match.title}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5 h-[14px]">
                {dateStr}
                {match.uploaded_by_username && (
                  <span className="ml-1">&middot; {match.uploaded_by_username}</span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <MatchSourceBadge sourceType={match.source_type} size="xs" />
            <StatusBadge status={match.status} />
          </div>
        </div>

        {/* Row 2: Metadata — fixed height slot */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400 dark:text-slate-500 h-[18px] mb-1 overflow-hidden">
          {hasTeams && (
            <span className="inline-flex items-center gap-1">
              {t1?.team_name || "Team 1"} vs {t2?.team_name || "Team 2"}
            </span>
          )}
          {match.description && (
            <span className="truncate max-w-[180px]">{match.description}</span>
          )}
          {isCompleted && (
            <span className="text-emerald-500 dark:text-emerald-400">AI review ready</span>
          )}
        </div>

        {/* Row 3: Status content — fixed height slot so cards don't shift */}
        <div className="h-[28px]">
          {isProcessing && job ? (
            <div>
              <div className="mb-0.5 flex items-center justify-between text-[11px] text-blue-600 dark:text-blue-400">
                <span className="truncate">{job.step_message || "Working\u2026"}</span>
                <span className="ml-2 font-semibold">{job.progress}%</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-blue-100 dark:bg-blue-900/40">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-500"
                  style={{ width: `${job.progress || 0}%` }}
                />
              </div>
            </div>
          ) : isFailed && job?.error_message ? (
            <div className="rounded-md bg-red-50 dark:bg-red-900/30 px-2.5 py-1.5 text-[11px] text-red-600 dark:text-red-400">
              <p className="line-clamp-1">{job.error_message}</p>
            </div>
          ) : null}
        </div>
      </div>

      {/* Actions — always rendered with stable height */}
      <div className="flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-700 px-4 py-2 min-h-[40px]">
        {isFailed && canWrite && (
          <button
            onClick={(e) => { e.stopPropagation(); onRetry(match.id); }}
            disabled={retrying}
            className="btn-secondary border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/30 px-2.5 py-1 text-[11px] text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
          >
            {retrying ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Retry
          </button>
        )}

        <span className="flex-1" />

        {canWrite && (
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(match); }}
            disabled={isProcessing}
            className="btn-secondary border-red-200 dark:border-red-800/60 px-2 py-1 text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:border-slate-200 dark:disabled:border-slate-600 disabled:text-slate-400"
            title={isProcessing ? "Cannot delete while processing" : "Delete match"}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    </div>
  );
}
