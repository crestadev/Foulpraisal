import { Link } from "react-router-dom";
import PublicTeamLogo from "./PublicTeamLogo";

export default function PublicTeamCard({ team, compact, orgSlug }) {
  const prefix = orgSlug ? `/${orgSlug}` : "";
  if (compact) {
    return (
      <Link
        to={`${prefix}/teams/${team.id}`}
        className="group flex items-center gap-3 rounded-xl border border-slate-200/40 bg-white/50 px-4 py-3 backdrop-blur-md transition-all duration-200 hover:-translate-y-[1px] hover:bg-white/60 dark:border-slate-700/40 dark:bg-slate-900/50 dark:hover:bg-slate-900/60"
      >
        <div className="transition-transform duration-200 group-hover:scale-105">
          <PublicTeamLogo team={team} size={32} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">{team.name}</p>
          {team.short_name && <p className="text-[11px] text-slate-400 dark:text-slate-500">{team.short_name}</p>}
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={`${prefix}/teams/${team.id}`}
      className="group flex items-center gap-4 rounded-xl border border-slate-200/40 bg-white/50 px-5 py-4 backdrop-blur-md transition-all duration-200 hover:-translate-y-[1px] hover:bg-white/60 dark:border-slate-700/40 dark:bg-slate-900/50 dark:hover:bg-slate-900/60"
    >
      <div className="transition-transform duration-200 group-hover:scale-105">
        <PublicTeamLogo team={team} size={44} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-slate-800 dark:text-white">{team.name}</p>
        {team.short_name && <p className="text-[11px] text-slate-400 dark:text-slate-500">{team.short_name}</p>}
      </div>
      <div className="shrink-0">
        <div
          className="h-5 w-5 rounded-full ring-2 ring-white/80 shadow-sm dark:ring-slate-700"
          style={{ background: team.color || "#3b82f6" }}
        />
      </div>
    </Link>
  );
}
