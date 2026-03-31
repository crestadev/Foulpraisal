/**
 * PublicTeamDetail — Team profile with stats, form, and recent public matches.
 */
import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Trophy } from "lucide-react";
import { getPublicTeam } from "../../api/publicApi";
import { PublicTeamLogo, PublicMatchCard } from "../../components/public";

const FORM_COLOR = { W: "bg-green-500", D: "bg-yellow-500", L: "bg-red-500" };

export default function PublicTeamDetail() {
  const { id } = useParams();
  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getPublicTeam(id).then((r) => setTeam(r.data)).catch(() => setError("Team not found.")).finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  if (error) return <div className="py-20 text-center"><p className="text-slate-400">{error}</p><Link to="/teams" className="mt-4 inline-block text-blue-400 hover:underline">← Teams</Link></div>;

  const stats = team.stats || {};
  const form = team.form || [];
  const matches = team.matches || [];

  return (
    <div className="space-y-6">
      <Link to="/teams" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} /> Teams</Link>

      {/* ── Profile ── */}
      <div className="flex items-center gap-5 rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 to-slate-950 px-6 py-6">
        <PublicTeamLogo team={team} size={72} />
        <div>
          <h1 className="text-2xl font-bold text-white">{team.name}</h1>
          {team.short_name && <p className="text-sm text-slate-400">{team.short_name}</p>}
          {form.length > 0 && (
            <div className="mt-2 flex gap-1">
              {form.map((f, i) => (
                <span key={i} className={`flex h-6 w-6 items-center justify-center rounded text-[10px] font-bold text-white ${FORM_COLOR[f] || "bg-slate-700"}`}>{f}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Stats Grid ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          { label: "Matches", value: stats.total_matches },
          { label: "Wins", value: stats.wins, color: "text-green-400" },
          { label: "Draws", value: stats.draws, color: "text-yellow-400" },
          { label: "Losses", value: stats.losses, color: "text-red-400" },
          { label: "GF", value: stats.goals_for },
          { label: "GA", value: stats.goals_against },
          { label: "Yellows", value: stats.yellow_cards, emoji: "🟨" },
          { label: "Reds", value: stats.red_cards, emoji: "🟥" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-center">
            <p className={`text-xl font-bold tabular-nums ${s.color || "text-white"}`}>{s.emoji || ""}{s.value ?? 0}</p>
            <p className="mt-0.5 text-[10px] text-slate-500 uppercase">{s.label}</p>
          </div>
        ))}
      </div>

      {/* ── Matches ── */}
      {matches.length > 0 && (
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
            <Trophy size={16} className="text-blue-400" /> Public Matches
          </h2>
          <div className="space-y-2">
            {matches.map((m) => <PublicMatchCard key={m.id} match={m} showDate showStatus />)}
          </div>
        </div>
      )}
    </div>
  );
}
