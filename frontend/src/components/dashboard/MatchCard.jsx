import { useNavigate } from "react-router-dom";
import {
  Trash2,
  RefreshCw,
  Loader2,
  Film,
  Radio,
  Eye,
  Play,
  Swords,
  Globe,
  Building2,
  Lock,
  User,
  Clock,
} from "lucide-react";
import StatusBadge from "./StatusBadge";
import MatchSourceBadge from "../shared/MatchSourceBadge";
import useAccess from "../../hooks/useAccess";



export default function MatchCard({
  match,
  canWrite,
  canDeleteMatch,
  currentUserId,
  isAdmin,
  showCreator = false,
  compact = false,
  onDelete,
  onRetry,
  retrying,
}) {
  const navigate = useNavigate();
  const { isReferee, roleName } = useAccess();
  const isProcessing = match.status === "processing";
  const isFailed = match.status === "failed";
  const isCompleted = match.status === "completed";
  const isLive = match.status === "live";
  const isLiveSource = match.source_type === "live" || match.planned_source === "live";
  const canStartLive = roleName === "org_admin" && isLiveSource && ["draft", "scheduled", "uploaded"].includes(match.status);
  const isOverdue = ["scheduled", "draft"].includes(match.status) && match.scheduled_kickoff && new Date(match.scheduled_kickoff) < new Date();
  // Delete rules: admin can delete any, CM own drafts only, analyst own drafts only
  const isProtectedState = ["finalized", "published", "processing"].includes(match.status);
  const isDraft = match.status === "draft";
  const canDelete = canDeleteMatch && (
    isAdmin ||
    (!isProtectedState && roleName === "competition_manager" && isDraft) ||
    (!isProtectedState && roleName === "analyst" && isDraft && String(match.uploaded_by) === String(currentUserId))
  );
  const job = match.latest_job;
  const lc = match.live_context;

  const dateStr = new Date(match.created_at).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const ta = match.team_assignments || [];
  const t1 = ta.find((a) => a.slot === 1);
  const t2 = ta.find((a) => a.slot === 2);
  const hasTeams = t1?.team_name || t2?.team_name || match.team_1_name || match.team_2_name;
  const team1Label = t1?.team_name || match.team_1_name || "Team 1";
  const team2Label = t2?.team_name || match.team_2_name || "Team 2";

  const handleClick = () => {
    if (isLive && lc?.session_id) {
      navigate(`/app/live-mode/session/${lc.session_id}`);
    } else if (isReferee) {
      navigate(`/app/live-control/${match.id}`);
    } else {
      navigate(`/app/matches/${match.id}`);
    }
  };

  const hasActions = canDelete || canStartLive || (isLive && lc?.session_id) || (isCompleted && isLiveSource && lc?.session_id) || (isFailed && canWrite);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleClick(); } }}
      className={`group flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 shadow-sm transition hover:shadow-lg hover:shadow-blue-600/5 hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400/60`}
    >
      {/* Card body */}
      <div className="flex-1 px-4 pt-4 pb-3">
        {/* Row 1: icon + title + badge */}
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div className="flex items-start gap-2 min-w-0">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition ${
              isLive
                ? "bg-red-50 dark:bg-red-900/30 text-red-500 dark:text-red-400"
                : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-900/30 group-hover:text-blue-600 dark:group-hover:text-blue-400"
            }`}>
              {isLiveSource ? <Radio size={16} /> : <Film size={16} />}
            </div>
            <div className="min-w-0">
              <p className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 leading-tight">
                {match.title}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5">
                {dateStr}
                {match.uploaded_by_username && (
                  <span className="ml-1">&middot; {match.uploaded_by_username}</span>
                )}
              </p>
              {currentUserId && match.uploaded_by && match.uploaded_by !== currentUserId && (
                <span className="mt-0.5 inline-flex items-center rounded bg-blue-50 dark:bg-blue-900/30 px-1 py-px text-[9px] font-medium text-blue-600 dark:text-blue-400">Assigned</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!compact && (match.visibility === "public" || match.visibility === "PUBLIC") && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                <Globe size={10} /> Public
              </span>
            )}
            {!compact && (match.visibility === "org_only" || match.visibility === "ORG_ONLY") && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                <Building2 size={10} /> Org
              </span>
            )}
            {!compact && (match.visibility === "private" || match.visibility === "PRIVATE") && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                <Lock size={10} /> Private
              </span>
            )}
            {!compact && <MatchSourceBadge sourceType={match.source_type} size="xs" />}
            <StatusBadge status={match.status} />
            {isOverdue && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 dark:bg-orange-900/30 px-1.5 py-0.5 text-[10px] font-semibold text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800/60">
                <Clock size={10} /> Overdue
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Team matchup */}
        {hasTeams ? (
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-700/50 px-3 py-1.5 mb-2">
            <Swords size={12} className="shrink-0 text-slate-400 dark:text-slate-500" />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
              {team1Label}
            </span>
            <span className="text-[10px] text-slate-400 dark:text-slate-500">vs</span>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
              {team2Label}
            </span>
          </div>
        ) : (
          <div className="h-[30px]" />
        )}

        {/* Creator row — shown on org/admin views */}
        {showCreator && match.uploaded_by_username && (
          <div className="flex items-center gap-2 mb-2">
            {match.uploaded_by_profile_picture ? (
              <img
                src={match.uploaded_by_profile_picture}
                alt=""
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-600">
                <User size={10} className="text-slate-500 dark:text-slate-400" />
              </div>
            )}
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {match.uploaded_by_first_name || match.uploaded_by_username}
            </span>
          </div>
        )}

        {/* Row 3: Metadata */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400 dark:text-slate-500 min-h-[16px] mb-1 overflow-hidden">
          {!isLiveSource && match.description && (
            <span className="truncate max-w-[180px]">{match.description}</span>
          )}
          {isCompleted && !isLiveSource && (
            <span className="text-emerald-500 dark:text-emerald-400">AI review ready</span>
          )}
          {isLiveSource && lc?.event_summary && (
            <span className="text-emerald-600 dark:text-emerald-400">
              {lc.event_summary.goals > 0 && `${lc.event_summary.goals}G `}
              {lc.event_summary.yellow_cards > 0 && `${lc.event_summary.yellow_cards}YC `}
              {lc.event_summary.red_cards > 0 && `${lc.event_summary.red_cards}RC`}
              {lc.event_summary.has_full_time && " · FT"}
            </span>
          )}
          {isLive && (
            <span className="inline-flex items-center gap-1 text-red-500 dark:text-red-400 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
              Recording
            </span>
          )}
          {isLiveSource && lc?.total_incidents > 0 && (
            <span className="text-amber-500 dark:text-amber-400">
              {lc.total_incidents} incident{lc.total_incidents !== 1 ? "s" : ""}
              {lc.pending_incidents > 0 && ` (${lc.pending_incidents} pending)`}
            </span>
          )}
        </div>

        {/* Row 4: Status content */}
        <div className="min-h-[8px]">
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

      {/* Actions — only show when there are buttons */}
      {hasActions && (
        <div className="flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-700 px-4 py-2">
        {/* Live-specific actions */}
        {canStartLive && (
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/app/live-control/${match.id}`); }}
            className="btn-secondary border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1 text-[11px] text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50"
          >
            <Radio size={12} /> Start Live
          </button>
        )}
        {isLive && lc?.session_id && (
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/app/live-mode/session/${lc.session_id}`); }}
            className="btn-secondary border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-900/30 px-2.5 py-1 text-[11px] text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <Play size={12} /> Resume
          </button>
        )}
        {isCompleted && isLiveSource && lc?.session_id && (
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/app/live-mode/session/${lc.session_id}`); }}
            className="btn-secondary border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1 text-[11px] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            <Eye size={12} /> Review
          </button>
        )}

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

        {canDelete && (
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
      )}
    </div>
  );
}
