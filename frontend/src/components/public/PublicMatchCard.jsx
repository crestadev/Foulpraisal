import { Link } from "react-router-dom";
import { Circle } from "lucide-react";
import PublicTeamLogo from "./PublicTeamLogo";

/* Map internal status to clean public label */
const PUBLIC_LABEL = {
  scheduled: "Upcoming",
  uploaded: "Upcoming",
  draft: "Upcoming",
  live: "Live",
  completed: "Completed",
};

function getPublicLabel(match) {
  return match.public_label || PUBLIC_LABEL[match.status] || null;
}

export default function PublicMatchCard({ match, showLive, showDate, showStatus }) {
  const home = match.home_team;
  const away = match.away_team;
  const isLive = showLive || match.status === "live";
  const hasScore = match.status === "completed" || match.status === "live";

  return (
    <Link
      to={`/matches/${match.id}`}
      className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 transition hover:border-slate-700 hover:bg-slate-900"
    >
      {isLive && (
        <span className="flex items-center gap-1 rounded-full bg-red-600/20 px-2 py-0.5 text-[10px] font-bold uppercase text-red-400">
          <Circle size={6} className="fill-red-500 text-red-500 animate-pulse" /> Live
        </span>
      )}

      {showDate && (
        <span className="w-20 shrink-0 text-xs text-slate-500">
          {new Date(match.updated_at || match.created_at).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
      )}

      <div className="flex flex-1 items-center gap-2 min-w-0">
        <PublicTeamLogo team={home} size={22} />
        <span className="truncate text-sm font-medium text-slate-200">
          {home?.name || "Home"}
        </span>
      </div>

      {hasScore ? (
        <div className="flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-sm font-bold tabular-nums">
          <span className="text-white">{match.goals_home ?? "-"}</span>
          <span className="text-slate-600">-</span>
          <span className="text-white">{match.goals_away ?? "-"}</span>
        </div>
      ) : (
        <div className="flex flex-col items-center">
          <span className="text-xs font-medium text-blue-400">
            {match.scheduled_kickoff
              ? new Date(match.scheduled_kickoff).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "TBD"}
          </span>
          <span className="text-[10px] text-slate-600">vs</span>
        </div>
      )}

      <div className="flex flex-1 items-center justify-end gap-2 min-w-0">
        <span className="truncate text-right text-sm font-medium text-slate-200">
          {away?.name || "Away"}
        </span>
        <PublicTeamLogo team={away} size={22} />
      </div>

      {showStatus && getPublicLabel(match) && (
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
            match.status === "live"
              ? "bg-red-600/20 text-red-400"
              : match.status === "completed"
              ? "bg-green-600/20 text-green-400"
              : "bg-blue-600/20 text-blue-400"
          }`}
        >
          {getPublicLabel(match)}
        </span>
      )}

      {match.organization_name && !showDate && (
        <span className="hidden shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-500 sm:inline">
          {match.organization_name}
        </span>
      )}
    </Link>
  );
}
