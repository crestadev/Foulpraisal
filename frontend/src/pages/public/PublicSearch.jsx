/**
 * PublicSearch — Search matches and teams across the public surface.
 */
import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Film, Users } from "lucide-react";
import { searchPublic } from "../../api/publicApi";
import { PublicMatchCard, PublicTeamCard, EmptyStateBlock } from "../../components/public";

export default function PublicSearch() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const [input, setInput] = useState(q);
  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(false);

  const doSearch = useCallback(() => {
    if (!q || q.length < 2) { setMatches([]); setTeams([]); return; }
    setLoading(true);
    searchPublic(q)
      .then((r) => { setMatches(r.data.matches || []); setTeams(r.data.teams || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [q]);

  useEffect(() => { doSearch(); }, [doSearch]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (input.trim()) setParams({ q: input.trim() });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="flex overflow-hidden rounded-xl border border-slate-700 bg-slate-800/80">
        <div className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search teams, matches..."
            className="w-full bg-transparent py-3 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none"
            autoFocus
          />
        </div>
        <button type="submit" className="bg-blue-600 px-6 text-sm font-semibold text-white transition hover:bg-blue-500">Search</button>
      </form>

      {loading && <div className="flex justify-center py-10"><div className="h-6 w-6 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>}

      {!loading && q && (
        <>
          {/* Teams */}
          {teams.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-400"><Users size={14} /> Teams ({teams.length})</h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {teams.map((t) => <PublicTeamCard key={t.id} team={t} compact />)}
              </div>
            </section>
          )}

          {/* Matches */}
          {matches.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-400"><Film size={14} /> Matches ({matches.length})</h2>
              <div className="space-y-2">
                {matches.map((m) => <PublicMatchCard key={m.id} match={m} showStatus />)}
              </div>
            </section>
          )}

          {matches.length === 0 && teams.length === 0 && (
            <EmptyStateBlock
              icon={Search}
              title={`No Results for "${q}"`}
              description="Try a different search term."
            />
          )}
        </>
      )}
    </div>
  );
}
