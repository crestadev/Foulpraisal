import { Link } from "react-router-dom";
import {
  Eye,
  Trash2,
  RefreshCw,
  Loader2,
  Film,
} from "lucide-react";
import StatusBadge from "./StatusBadge";

export default function MatchCard({
  match,
  canWrite,
  onDelete,
  onRetry,
  retrying,
}) {
  const isProcessing = match.status === "processing";
  const isFailed = match.status === "failed";
  const isCompleted = match.status === "completed";
  const job = match.latest_job;

  return (
    <div className="group flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
      {/* Card header */}
      <div className="flex-1 p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 group-hover:bg-blue-50 group-hover:text-blue-600 transition">
              <Film size={18} />
            </div>
            <div className="min-w-0">
              <Link
                to={`/matches/${match.id}`}
                className="block truncate text-sm font-semibold text-slate-800 hover:text-blue-700"
              >
                {match.title}
              </Link>
              <p className="text-xs text-slate-400">
                {new Date(match.created_at).toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
                {match.uploaded_by_username && (
                  <span className="ml-1.5">
                    &middot; {match.uploaded_by_username}
                  </span>
                )}
              </p>
            </div>
          </div>
          <StatusBadge status={match.status} />
        </div>

        {match.description && (
          <p className="mb-3 line-clamp-2 text-xs leading-5 text-slate-500">
            {match.description}
          </p>
        )}

        {/* Progress bar when processing */}
        {isProcessing && job && (
          <div className="mt-2">
            <div className="mb-1 flex items-center justify-between text-xs text-blue-600">
              <span className="truncate">{job.step_message || "Working\u2026"}</span>
              <span className="ml-2 font-semibold">{job.progress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
              <div
                className="h-full rounded-full bg-blue-500 transition-all duration-500"
                style={{ width: `${job.progress || 0}%` }}
              />
            </div>
          </div>
        )}

        {/* Error message when failed */}
        {isFailed && job?.error_message && (
          <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
            <p className="line-clamp-2">{job.error_message}</p>
          </div>
        )}
      </div>

      {/* Card actions */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3">
        <Link
          to={`/matches/${match.id}`}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          <Eye size={13} />
          View
        </Link>

        {isFailed && canWrite && (
          <button
            onClick={() => onRetry(match.id)}
            disabled={retrying}
            className="btn-secondary border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-700 hover:bg-amber-100 disabled:opacity-50"
          >
            {retrying ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RefreshCw size={13} />
            )}
            Retry
          </button>
        )}

        {canWrite && (
          <button
            onClick={() => onDelete(match)}
            disabled={isProcessing}
            className="btn-secondary ml-auto border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:border-slate-200 disabled:text-slate-400"
            title={isProcessing ? "Cannot delete while processing" : "Delete match"}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
