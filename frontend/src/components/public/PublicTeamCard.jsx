import { Link } from "react-router-dom";
import PublicTeamLogo from "./PublicTeamLogo";

export default function PublicTeamCard({ team, compact }) {
  if (compact) {
    return (
      <Link
        to={`/teams/${team.id}`}
        className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 transition hover:border-slate-700 hover:bg-slate-900"
      >
        <PublicTeamLogo team={team} size={32} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{team.name}</p>
          {team.short_name && <p className="text-xs text-slate-500">{team.short_name}</p>}
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={`/teams/${team.id}`}
      className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/60 px-5 py-4 transition hover:border-slate-700 hover:bg-slate-900"
    >
      <PublicTeamLogo team={team} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-white">{team.name}</p>
        {team.short_name && <p className="text-xs text-slate-500">{team.short_name}</p>}
      </div>
      <div className="shrink-0">
        <div
          className="h-5 w-5 rounded-full"
          style={{ background: team.color || "#3b82f6" }}
        />
      </div>
    </Link>
  );
}
