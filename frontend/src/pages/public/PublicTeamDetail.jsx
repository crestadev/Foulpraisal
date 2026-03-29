/**
 * PublicTeamDetail — View a single team and its public matches (unauthenticated).
 */
import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Film, AlertTriangle } from "lucide-react";
import { getPublicTeam } from "../../api/publicApi";

export default function PublicTeamDetail() {
  const { id } = useParams();
  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await getPublicTeam(id);
        setTeam(data);
      } catch {
        setError("Team not found.");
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

  if (error || !team) {
    return (
      <div className="py-16 text-center">
        <AlertTriangle size={40} className="mx-auto text-slate-600" />
        <p className="mt-3 text-slate-400">{error || "Team not found."}</p>
        <Link to="/public/teams" className="mt-4 inline-block text-sm text-blue-400 hover:text-blue-300">
          ← Back to teams
        </Link>
      </div>
    );
  }

  const matches = team.matches || [];

  return (
    <div className="space-y-8">
      <Link to="/public/teams" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ArrowLeft size={16} /> Back to teams
      </Link>

      {/* Team header */}
      <div className="flex items-center gap-5 rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
        {team.logo_url ? (
          <img src={team.logo_url} alt={team.name} className="h-16 w-16 rounded-xl object-cover" />
        ) : (
          <div
            className="flex h-16 w-16 items-center justify-center rounded-xl text-2xl font-bold text-white"
            style={{ backgroundColor: team.color || "#3b82f6" }}
          >
            {(team.short_name || team.name || "?")[0]}
          </div>
        )}
        <div>
          <h1 className="text-2xl font-bold text-white">{team.name}</h1>
          {team.short_name && <span className="text-sm text-slate-400">{team.short_name}</span>}
        </div>
      </div>

      {/* Public matches */}
      <div>
        <h2 className="mb-4 text-lg font-semibold text-white">
          Published Matches ({matches.length})
        </h2>
        {matches.length === 0 ? (
          <p className="text-sm text-slate-500">No published matches for this team yet.</p>
        ) : (
          <div className="space-y-3">
            {matches.map((m) => (
              <Link
                key={m.id}
                to={`/public/matches/${m.id}`}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/40 px-5 py-4 transition hover:border-slate-700 hover:bg-slate-900"
              >
                <div className="flex items-center gap-3">
                  <Film size={16} className="text-slate-500" />
                  <span className="font-medium text-white">
                    {m.title || `${m.home_team?.name || "Home"} vs ${m.away_team?.name || "Away"}`}
                  </span>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  {(m.goals_home != null || m.goals_away != null) && (
                    <span className="font-semibold text-slate-300">
                      {m.goals_home ?? "-"} — {m.goals_away ?? "-"}
                    </span>
                  )}
                  <span className="text-xs text-slate-600">
                    {new Date(m.created_at).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
