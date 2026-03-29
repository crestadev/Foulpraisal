/**
 * PublicMatchDetail — View a single published match (unauthenticated).
 */
import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Clock, Flag, AlertTriangle } from "lucide-react";
import { getPublicMatch } from "../../api/publicApi";

function formatTime(seconds) {
  if (seconds == null) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const EVENT_ICONS = {
  goal: "⚽",
  yellow_card: "🟨",
  red_card: "🟥",
  substitution: "🔄",
  foul_review: "📋",
  kick_off: "🏁",
  half_time: "⏸️",
  full_time: "🏁",
  note: "📝",
};

export default function PublicMatchDetail() {
  const { id } = useParams();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const { data } = await getPublicMatch(id);
        setMatch(data);
      } catch {
        setError("Match not found or not publicly available.");
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="py-16 text-center">
        <AlertTriangle size={40} className="mx-auto text-slate-600" />
        <p className="mt-3 text-slate-400">{error || "Match not found."}</p>
        <Link to="/public/matches" className="mt-4 inline-block text-sm text-blue-400 hover:text-blue-300">
          ← Back to matches
        </Link>
      </div>
    );
  }

  const home = match.home_team;
  const away = match.away_team;
  const events = match.events || [];

  return (
    <div className="space-y-8">
      <Link to="/public/matches" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ArrowLeft size={16} /> Back to matches
      </Link>

      {/* Header / Scoreboard */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs capitalize text-slate-400">
            {match.status}
          </span>
          {match.organization_name && (
            <span className="text-xs text-slate-500">{match.organization_name}</span>
          )}
        </div>
        <h1 className="mt-3 text-2xl font-bold text-white">
          {match.title || `${home?.name || "Team 1"} vs ${away?.name || "Team 2"}`}
        </h1>
        {match.description && <p className="mt-1 text-sm text-slate-400">{match.description}</p>}

        {/* Score */}
        <div className="mt-6 flex items-center justify-center gap-8">
          <div className="text-center">
            <div className="text-lg font-semibold text-white">{home?.name || "Home"}</div>
            <div className="mt-1 text-4xl font-bold text-blue-400">{match.goals_home ?? "-"}</div>
          </div>
          <span className="text-2xl text-slate-600">—</span>
          <div className="text-center">
            <div className="text-lg font-semibold text-white">{away?.name || "Away"}</div>
            <div className="mt-1 text-4xl font-bold text-red-400">{match.goals_away ?? "-"}</div>
          </div>
        </div>

        {/* Stats */}
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: "Yellow Cards", home: match.yellow_cards_home, away: match.yellow_cards_away, emoji: "🟨" },
            { label: "Red Cards", home: match.red_cards_home, away: match.red_cards_away, emoji: "🟥" },
            { label: "Substitutions", home: match.substitutions_home, away: match.substitutions_away, emoji: "🔄" },
          ].map(({ label, home: h, away: a, emoji }) => (
            (h != null || a != null) && (
              <div key={label} className="rounded-xl bg-slate-800/50 p-3 text-center">
                <div className="text-xs text-slate-500">{emoji} {label}</div>
                <div className="mt-1 text-sm font-semibold text-white">{h ?? 0} — {a ?? 0}</div>
              </div>
            )
          ))}
        </div>
      </div>

      {/* Events Timeline */}
      {events.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Match Events</h2>
          <div className="space-y-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start gap-3 rounded-xl bg-slate-800/40 px-4 py-3"
              >
                <span className="mt-0.5 text-lg">{EVENT_ICONS[ev.event_type] || "🔹"}</span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white">
                      {ev.event_type_display || ev.event_type}
                    </span>
                    {ev.team_name && (
                      <span className="rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-300">
                        {ev.team_name}
                      </span>
                    )}
                  </div>
                  {(ev.primary_player_name || ev.note) && (
                    <p className="mt-0.5 text-xs text-slate-400">
                      {ev.primary_player_name}
                      {ev.secondary_player_name && ` → ${ev.secondary_player_name}`}
                      {ev.note && ` — ${ev.note}`}
                    </p>
                  )}
                </div>
                {ev.offset_seconds != null && (
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <Clock size={12} /> {formatTime(ev.offset_seconds)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Date */}
      <div className="text-right text-xs text-slate-600">
        Published {new Date(match.created_at).toLocaleDateString()}
      </div>
    </div>
  );
}
