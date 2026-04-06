/**
 * PublicMatchDetail — Single published match view with scoreboard, timeline, stats, optional video.
 */
import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Film, Clock, MapPin, Trophy } from "lucide-react";
import { getPublicMatch } from "../../api/publicApi";
import { PublicTeamLogo, PublicStatusBadge } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

const EVENT_ICON = {
  goal: "⚽", yellow_card: "🟨", red_card: "🟥", substitution: "🔄",
  kick_off: "🏁", half_time: "⏸️", full_time: "🏆", foul_review: "⚠️", note: "📝",
};

function formatOffset(sec) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  return `${m}'`;
}

function TeamBlock({ team, fallback, prefix = "" }) {
  const inner = (
    <>
      <PublicTeamLogo team={team} size={56} />
      <p className="text-center text-sm font-bold text-slate-800 dark:text-white sm:text-base">{team?.name || fallback}</p>
      {team?.short_name && <p className="text-xs text-slate-400 dark:text-slate-500">{team.short_name}</p>}
    </>
  );
  if (team?.id) {
    return <Link to={`${prefix}/teams/${team.id}`} className="flex flex-col items-center gap-2 transition hover:opacity-80">{inner}</Link>;
  }
  return <div className="flex flex-col items-center gap-2">{inner}</div>;
}

/* Glass card helper */
const GLASS = "rounded-2xl border border-slate-200/40 bg-white/50 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/50";
const GLASS_SM = "rounded-xl border border-slate-200/40 bg-white/45 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/45";

export default function PublicMatchDetail() {
  const { id } = useParams();
  const { orgSlug } = usePublicOrg();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const prefix = orgSlug ? `/${orgSlug}` : "";

  useEffect(() => {
    if (!orgSlug) return;
    getPublicMatch(orgSlug, id)
      .then((r) => setMatch(r.data))
      .catch(() => setError("Match not found or not public."))
      .finally(() => setLoading(false));
  }, [orgSlug, id]);

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  if (error) return <div className="py-20 text-center"><p className="text-slate-400">{error}</p><Link to={prefix || "/"} className="mt-4 inline-block text-blue-600 hover:underline dark:text-blue-400">← Home</Link></div>;

  const home = match.home_team || {};
  const away = match.away_team || {};
  const events = match.events || [];
  const isCancelled = match.workflow_state === "cancelled";
  const isLive = !isCancelled && (match.status === "live" || match.is_live);

  return (
    <div className="space-y-6">
      <Link to={prefix || "/"} className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors duration-200 hover:text-slate-700 dark:hover:text-white"><ArrowLeft size={16} /> Back</Link>

      {/* ── Scoreboard ── */}
      <div className={`overflow-hidden ${GLASS}`}>
        {/* Status bar */}
        <div className="flex items-center justify-between border-b border-slate-200/30 px-5 py-2.5 dark:border-slate-700/30">
          <div className="flex items-center gap-2.5">
            <PublicStatusBadge status={match.status} workflowState={match.workflow_state} />
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {match.source_type === "live" ? "Live Source" : "Uploaded"}
            </span>
          </div>
          {match.organization_name && <span className="text-xs text-slate-400 dark:text-slate-500">{match.organization_name}</span>}
        </div>

        {/* Cancelled banner */}
        {isCancelled && (
          <div className="flex items-center justify-center gap-2 border-b border-red-200/30 bg-red-500/5 py-3 dark:border-red-900/20 dark:bg-red-500/10">
            <span className="text-sm font-bold uppercase tracking-wider text-red-600 dark:text-red-400">This fixture has been cancelled</span>
          </div>
        )}

        {/* Live indicator */}
        {isLive && (
          <div className="flex items-center justify-center gap-2 border-b border-red-200/30 bg-red-500/5 py-1.5 dark:border-red-900/20 dark:bg-red-500/10">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400">Live</span>
          </div>
        )}

        {/* Teams + Score */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-6 py-8 sm:py-10">
          <TeamBlock team={home} fallback="Home" prefix={prefix} />
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-3 text-4xl font-extrabold tabular-nums sm:text-5xl">
              <span className="text-slate-900 dark:text-white">{match.goals_home ?? "-"}</span>
              <span className="text-slate-300 dark:text-slate-600">:</span>
              <span className="text-slate-900 dark:text-white">{match.goals_away ?? "-"}</span>
            </div>
            {match.scheduled_kickoff && match.status === "uploaded" && (
              <p className="mt-1 flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400">
                <Clock size={12} />
                {new Date(match.scheduled_kickoff).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>
          <TeamBlock team={away} fallback="Away" prefix={prefix} />
        </div>
      </div>

      {/* ── Summary Cards ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Goals", home: match.goals_home, away: match.goals_away, emoji: "⚽" },
          { label: "Yellow Cards", home: match.yellow_cards_home, away: match.yellow_cards_away, emoji: "🟨" },
          { label: "Red Cards", home: match.red_cards_home, away: match.red_cards_away, emoji: "🟥" },
          { label: "Substitutions", home: match.substitutions_home, away: match.substitutions_away, emoji: "🔄" },
        ].map((s) => (
          <div key={s.label} className="group rounded-xl border border-slate-200/30 bg-white/60 p-4 text-center shadow-sm backdrop-blur-lg transition-all duration-200 hover:-translate-y-[1px] hover:shadow-lg dark:border-slate-600/30 dark:bg-slate-800/60">
            <p className="text-lg transition-transform duration-200 group-hover:scale-110">{s.emoji}</p>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">{s.label}</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-slate-800 dark:text-white">{s.home ?? 0} - {s.away ?? 0}</p>
          </div>
        ))}
      </div>

      {/* ── Published Video ── */}
      {match.video_url && (
        <div className={`overflow-hidden ${GLASS}`}>
          <div className="flex items-center gap-2 border-b border-slate-200/30 px-4 py-2.5 dark:border-slate-700/30">
            <Film size={14} className="text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-white">Match Video</h3>
          </div>
          <video src={match.video_url} controls className="w-full" />
        </div>
      )}

      {/* ── Event Timeline ── */}
      {events.length > 0 && (
        <div className={GLASS}>
          <div className="border-b border-slate-200/30 px-4 py-3 dark:border-slate-700/30">
            <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-white">Match Timeline</h3>
          </div>
          <div className="divide-y divide-slate-100/50 dark:divide-slate-800/30">
            {events.map((ev) => (
              <div key={ev.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-10 shrink-0 text-right text-xs font-medium text-slate-400 dark:text-slate-500">{formatOffset(ev.offset_seconds)}</span>
                <span className="text-base">{EVENT_ICON[ev.event_type] || "📋"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-700 dark:text-white">
                    {ev.primary_player_name || ev.event_type.replace(/_/g, " ")}
                    {ev.secondary_player_name && <span className="text-slate-400"> → {ev.secondary_player_name}</span>}
                  </p>
                  {ev.team_name && <p className="text-xs text-slate-400 dark:text-slate-500">{ev.team_name}</p>}
                  {ev.note && ev.event_type !== "foul_review" && <p className="text-xs italic text-slate-400 dark:text-slate-500">{ev.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Match Details ── */}
      {(match.competition || match.stage || match.venue || match.description) && (
        <div className={GLASS}>
          <div className="border-b border-slate-200/30 px-4 py-3 dark:border-slate-700/30">
            <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-white">Match Details</h3>
          </div>
          <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
            {match.competition && (
              <div className="flex items-start gap-2.5">
                <Trophy size={14} className="mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Competition</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{match.competition}{match.stage ? ` · ${match.stage}` : ""}</p>
                </div>
              </div>
            )}
            {!match.competition && match.stage && (
              <div className="flex items-start gap-2.5">
                <Trophy size={14} className="mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Stage</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{match.stage}</p>
                </div>
              </div>
            )}
            {match.venue && (
              <div className="flex items-start gap-2.5">
                <MapPin size={14} className="mt-0.5 shrink-0 text-blue-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Venue</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{match.venue}</p>
                </div>
              </div>
            )}
            {match.scheduled_kickoff && (
              <div className="flex items-start gap-2.5">
                <Clock size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Kick-off</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{new Date(match.scheduled_kickoff).toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </div>
            )}
            {match.description && (
              <div className="sm:col-span-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Description</p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{match.description}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Match info footer ── */}
      <div className="rounded-xl border border-slate-200/30 bg-white/60 px-4 py-3 text-xs font-medium text-slate-600 shadow-sm backdrop-blur-lg dark:border-slate-600/30 dark:bg-slate-800/60 dark:text-slate-300">
        <p>{match.organization_name}{match.created_at ? ` · ${new Date(match.created_at).toLocaleDateString()}` : ""}</p>
      </div>
    </div>
  );
}
