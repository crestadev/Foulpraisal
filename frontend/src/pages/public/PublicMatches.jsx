/**
 * PublicMatches — Browse published matches (unauthenticated).
 */
import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Film, Search, Trophy, AlertTriangle } from "lucide-react";
import { listPublicMatches } from "../../api/publicApi";

function MatchCard({ match }) {
  const home = match.home_team;
  const away = match.away_team;
  return (
    <Link
      to={`/public/matches/${match.id}`}
      className="block rounded-2xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-slate-700 hover:bg-slate-900"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Film size={14} />
          <span className="capitalize">{match.status}</span>
        </div>
        {match.organization_name && (
          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">
            {match.organization_name}
          </span>
        )}
      </div>

      <h3 className="mt-3 text-lg font-semibold text-white">
        {match.title || `${home?.name || "Team 1"} vs ${away?.name || "Team 2"}`}
      </h3>

      {/* Score */}
      {(match.goals_home != null || match.goals_away != null) && (
        <div className="mt-3 flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-white">{home?.name || "Home"}</span>
            <span className="rounded bg-blue-600/20 px-2 py-0.5 text-lg font-bold text-blue-400">
              {match.goals_home ?? "-"}
            </span>
          </div>
          <span className="text-slate-600">—</span>
          <div className="flex items-center gap-2">
            <span className="rounded bg-red-600/20 px-2 py-0.5 text-lg font-bold text-red-400">
              {match.goals_away ?? "-"}
            </span>
            <span className="font-semibold text-white">{away?.name || "Away"}</span>
          </div>
        </div>
      )}

      {/* Stats row */}
      <div className="mt-3 flex gap-4 text-xs text-slate-500">
        {match.yellow_cards_home != null && (
          <span>🟨 {match.yellow_cards_home + (match.yellow_cards_away || 0)}</span>
        )}
        {match.red_cards_home != null && (
          <span>🟥 {match.red_cards_home + (match.red_cards_away || 0)}</span>
        )}
        <span className="ml-auto">
          {new Date(match.created_at).toLocaleDateString()}
        </span>
      </div>
    </Link>
  );
}

export default function PublicMatches() {
  const [search, setSearch] = useSearchParams();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const query = search.get("search") || "";

  const fetchMatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (query) params.search = query;
      const { data } = await listPublicMatches(params);
      setMatches(Array.isArray(data) ? data : data.results || []);
    } catch (err) {
      setError("Unable to load matches. Please try again later.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { fetchMatches(); }, [fetchMatches]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Public Matches</h1>
          <p className="text-sm text-slate-400">Published match results and statistics</p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search matches..."
              value={query}
              onChange={(e) => setSearch(e.target.value ? { search: e.target.value } : {})}
              className="rounded-xl border border-slate-700 bg-slate-800 py-2 pl-9 pr-4 text-sm text-white placeholder-slate-500 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </form>
      </div>

      {loading && (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-800 bg-red-900/20 px-4 py-3 text-sm text-red-400">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {!loading && !error && matches.length === 0 && (
        <div className="py-16 text-center">
          <Trophy size={40} className="mx-auto text-slate-600" />
          <p className="mt-3 text-slate-400">No published matches found.</p>
        </div>
      )}

      {!loading && !error && matches.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} />
          ))}
        </div>
      )}
    </div>
  );
}
