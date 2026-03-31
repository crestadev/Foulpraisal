/**
 * PublicMatchDetail — Single published match view with scoreboard, timeline, stats, optional video.
 */
import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Film, Clock } from "lucide-react";
import { getPublicMatch } from "../../api/publicApi";
import { PublicTeamLogo, PublicStatusBadge } from "../../components/public";

/* ── Helpers ──────────────────────────────────────────────────────── */

const EVENT_ICON = {
  goal: "⚽", yellow_card: "🟨", red_card: "🟥", substitution: "🔄",
  kick_off: "🏁", half_time: "⏸️", full_time: "🏆", foul_review: "⚠️", note: "📝",
};

function formatOffset(sec) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}'`;
}

function TeamBlock({ team, fallback }) {
  const inner = (
    <>
      <PublicTeamLogo team={team} size={56} />
      <p className="text-center text-sm font-bold text-white sm:text-base">{team?.name || fallback}</p>
      {team?.short_name && <p className="text-xs text-slate-500">{team.short_name}</p>}
    </>
  );
  if (team?.id) {
    return (
      <Link to={`/teams/${team.id}`} className="flex flex-col items-center gap-2 transition hover:opacity-80">
        {inner}
      </Link>
    );
  }
  return <div className="flex flex-col items-center gap-2">{inner}</div>;
}

/* ── Main ─────────────────────────────────────────────────────────── */

export default function PublicMatchDetail() {
  const { id } = useParams();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getPublicMatch(id)
      .then((r) => setMatch(r.data))
      .catch(() => setError("Match not found or not public."))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  if (error) return <div className="py-20 text-center"><p className="text-slate-400">{error}</p><Link to="/" className="mt-4 inline-block text-blue-400 hover:underline">← Home</Link></div>;

  const home = match.home_team || {};
  const away = match.away_team || {};
  const events = match.events || [];
  const isLive = match.status === "live" || match.is_live;

  return (
    <div className="space-y-6">
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} /> Back</Link>

      {/* ── Scoreboard ── */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950">
        {/* Status bar */}
        <div className="flex items-center justify-between border-b border-slate-800/50 px-5 py-2">
          <div className="flex items-center gap-2">
            <PublicStatusBadge status={match.status} />
            <span className="text-xs text-slate-500">
              {match.source_type === "live" ? "Live Source" : "Uploaded"}
            </span>
          </div>
          {match.organization_name && <span className="text-xs text-slate-500">{match.organization_name}</span>}
        </div>

        {/* Live indicator */}
        {isLive && (
          <div className="flex items-center justify-center gap-2 border-b border-red-900/30 bg-red-950/40 py-1.5">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-red-400">Live</span>
          </div>
        )}

        {/* Teams + Score */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-6 py-8 sm:py-10">
          {/* Home */}
          <TeamBlock team={home} fallback="Home" />

          {/* Score */}
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-3 text-4xl font-extrabold tabular-nums sm:text-5xl">
              <span className="text-white">{match.goals_home ?? "-"}</span>
              <span className="text-slate-700">:</span>
              <span className="text-white">{match.goals_away ?? "-"}</span>
            </div>
            {match.scheduled_kickoff && match.status === "uploaded" && (
              <p className="mt-1 flex items-center gap-1 text-xs text-blue-400">
                <Clock size={12} />
                {new Date(match.scheduled_kickoff).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>

          {/* Away */}
          <TeamBlock team={away} fallback="Away" />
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
          <div key={s.label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center">
            <p className="text-lg">{s.emoji}</p>
            <p className="mt-1 text-xs text-slate-500">{s.label}</p>
            <p className="mt-0.5 text-sm font-semibold text-white tabular-nums">{s.home ?? 0} - {s.away ?? 0}</p>
          </div>
        ))}
      </div>

      {/* ── Published Video ── */}
      {match.video_url && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="flex items-center gap-2 border-b border-slate-800/50 px-4 py-2">
            <Film size={14} className="text-blue-400" />
            <h3 className="text-sm font-semibold text-white">Match Video</h3>
          </div>
          <video src={match.video_url} controls className="w-full" />
        </div>
      )}

      {/* ── Event Timeline ── */}
      {events.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="border-b border-slate-800/50 px-4 py-3">
            <h3 className="text-sm font-semibold text-white">Match Timeline</h3>
          </div>
          <div className="divide-y divide-slate-800/50">
            {events.map((ev) => (
              <div key={ev.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-10 shrink-0 text-right text-xs font-medium text-slate-500">{formatOffset(ev.offset_seconds)}</span>
                <span className="text-base">{EVENT_ICON[ev.event_type] || "📋"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-white">
                    {ev.primary_player_name || ev.event_type.replace(/_/g, " ")}
                    {ev.secondary_player_name && <span className="text-slate-400"> → {ev.secondary_player_name}</span>}
                  </p>
                  {ev.team_name && <p className="text-xs text-slate-500">{ev.team_name}</p>}
                  {ev.note && ev.event_type !== "foul_review" && <p className="text-xs text-slate-600 italic">{ev.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Match info ── */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3 text-xs text-slate-500">
        <p>Created: {new Date(match.created_at).toLocaleString()}</p>
        {match.title && <p className="mt-0.5">Title: {match.title}</p>}
        {match.description && <p className="mt-0.5">{match.description}</p>}
      </div>
    </div>
  );
}
