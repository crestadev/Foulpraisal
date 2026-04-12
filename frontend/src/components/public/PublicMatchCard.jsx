import { Link } from "react-router-dom";
import { Circle, Trophy, Sparkles, Clock } from "lucide-react";
import PublicTeamLogo from "./PublicTeamLogo";

const PUBLIC_LABEL = {
  scheduled: "Upcoming",
  uploaded: "Upcoming",
  draft: "Upcoming",
  live: "Live",
  completed: "Completed",
  cancelled: "Cancelled",
};

function getPublicLabel(match) {
  if (match.workflow_state === "cancelled") return "Cancelled";
  return match.public_label || PUBLIC_LABEL[match.status] || null;
}

export default function PublicMatchCard({ match, showLive, showDate, showStatus, orgSlug }) {
  const home = match.home_team;
  const away = match.away_team;
  const isCancelled = match.workflow_state === "cancelled";
  const isLive = !isCancelled && (showLive || match.status === "live");
  const isOverdue = !isCancelled && !isLive &&
    match.scheduled_kickoff &&
    new Date(match.scheduled_kickoff) < new Date() &&
    ["scheduled", "draft"].includes(match.status);
  const hasScore = !isCancelled && (match.goals_home != null || match.goals_away != null);
  const meta = [match.competition, match.stage].filter(Boolean).join(" · ");
  const hasTopBar = match.title || meta || showDate || isLive || isCancelled || showStatus || match.has_ai_analysis;
  const prefix = orgSlug ? `/${orgSlug}` : "";

  return (
    <Link
      to={`${prefix}/matches/${match.id}`}
      className={`group relative flex flex-col overflow-hidden rounded-xl border shadow-sm transition-all duration-200 hover:-translate-y-[1px] hover:shadow-md ${
        isCancelled
          ? "border-red-300/50 bg-white/80 opacity-70 dark:border-red-800/40 dark:bg-slate-900/80"
          : isLive
          ? "border-red-200/40 bg-white/50 backdrop-blur-md dark:border-red-800/40 dark:bg-slate-900/50"
          : "border-slate-200/40 bg-white/50 backdrop-blur-md hover:bg-white/60 dark:border-slate-700/40 dark:bg-slate-900/50 dark:hover:bg-slate-900/60"
      }`}
    >
      {/* Top bar — title, competition, date, status */}
      {hasTopBar && (
        <div className="flex items-center gap-2 border-b border-slate-100/80 px-3.5 py-1.5 dark:border-slate-800/50">
          {isCancelled && (
            <span className="rounded bg-red-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-600 dark:bg-red-500/15 dark:text-red-400">
              Cancelled
            </span>
          )}
          {isOverdue && (
            <span className="flex items-center gap-1 rounded bg-orange-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
              <Clock size={9} /> Overdue
            </span>
          )}
          {isLive && (
            <span className="flex items-center gap-1 rounded bg-red-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-600 dark:bg-red-500/15 dark:text-red-400">
              <Circle size={5} className="fill-red-500 text-red-500 animate-pulse" /> Live
            </span>
          )}
          {match.title && (
            <span className="truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">{match.title}</span>
          )}
          {match.title && meta && <span className="text-[10px] text-slate-300 dark:text-slate-600">|</span>}
          {meta && (
            <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Trophy size={10} className="text-amber-500" />
              {meta}
            </span>
          )}
          <span className="flex-1" />
          {match.has_ai_analysis && (
            <span className="flex items-center gap-1 rounded bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
              <Sparkles size={10} /> AI Analyzed
            </span>
          )}
          {showDate && (
            <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              {new Date(match.scheduled_kickoff || match.updated_at || match.created_at).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
          )}
          {showStatus && getPublicLabel(match) && !isCancelled && !isLive && (
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                match.status === "completed"
                  ? "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400"
                  : "bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
              }`}
            >
              {getPublicLabel(match)}
            </span>
          )}
        </div>
      )}

      {/* Main row — teams + score */}
      <div className="flex items-center gap-3 px-3.5 py-2.5">
        {/* Home team */}
        <div className="flex flex-1 items-center gap-2.5 min-w-0">
          <PublicTeamLogo team={home} size={28} />
          <span className={`truncate text-[13px] font-bold leading-tight ${
            isCancelled ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-800 dark:text-white"
          }`}>
            {home?.name || "TBD"}
          </span>
        </div>

        {/* Score / Kickoff */}
        {hasScore ? (
          <div className="flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-1.5 shadow-sm dark:bg-slate-700">
            <span className="text-sm font-extrabold tabular-nums text-white">{match.goals_home ?? 0}</span>
            <span className="text-[10px] font-medium text-slate-400">—</span>
            <span className="text-sm font-extrabold tabular-nums text-white">{match.goals_away ?? 0}</span>
          </div>
        ) : isCancelled ? (
          <div className="rounded-lg bg-red-50 px-3.5 py-1.5 dark:bg-red-950/30">
            <span className="text-[11px] font-bold uppercase text-red-400 dark:text-red-500">OFF</span>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-lg bg-blue-50/80 px-3 py-1 dark:bg-blue-950/30">
              <span className="text-[9px] font-bold uppercase tracking-wide text-blue-500/80 dark:text-blue-400/80">
                Kickoff
              </span>
            <span className="text-[11px] font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {match.scheduled_kickoff
                ? new Date(match.scheduled_kickoff).toLocaleTimeString(undefined, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "TBD"}
            </span>
          </div>
        )}

        {/* Away team */}
        <div className="flex flex-1 items-center justify-end gap-2.5 min-w-0">
          <span className={`truncate text-right text-[13px] font-bold leading-tight ${
            isCancelled ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-800 dark:text-white"
          }`}>
            {away?.name || "TBD"}
          </span>
          <PublicTeamLogo team={away} size={28} />
        </div>
      </div>
    </Link>
  );
}
