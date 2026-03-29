/**
 * PublicTeams — Browse teams from published matches (unauthenticated).
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Users, AlertTriangle } from "lucide-react";
import { listPublicTeams } from "../../api/publicApi";

export default function PublicTeams() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await listPublicTeams();
        setTeams(Array.isArray(data) ? data : data.results || []);
      } catch {
        setError("Unable to load teams.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Teams</h1>
        <p className="text-sm text-slate-400">Teams featured in published matches</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-800 bg-red-900/20 px-4 py-3 text-sm text-red-400">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {!error && teams.length === 0 && (
        <div className="py-16 text-center">
          <Users size={40} className="mx-auto text-slate-600" />
          <p className="mt-3 text-slate-400">No teams with published matches yet.</p>
        </div>
      )}

      {teams.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => (
            <Link
              key={team.id}
              to={`/public/teams/${team.id}`}
              className="flex items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-blue-600 hover:bg-slate-900 hover:shadow-md"
            >
              {team.logo_url ? (
                <img src={team.logo_url} alt={team.name} className="h-12 w-12 rounded-xl object-cover" />
              ) : (
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl text-lg font-bold text-white"
                  style={{ backgroundColor: team.color || "#3b82f6" }}
                >
                  {(team.short_name || team.name || "?")[0]}
                </div>
              )}
              <div>
                <h3 className="font-semibold text-white">{team.name}</h3>
                {team.short_name && (
                  <span className="text-xs text-slate-500">{team.short_name}</span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
