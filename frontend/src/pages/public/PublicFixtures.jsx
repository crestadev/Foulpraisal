/**
 * PublicFixtures — Upcoming scheduled public matches with team filter and pagination.
 */
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Calendar, Filter, ChevronLeft, ChevronRight, X } from "lucide-react";
import { listPublicFixtures, listPublicTeams } from "../../api/publicApi";
import { PublicMatchCard, EmptyStateBlock } from "../../components/public";

export default function PublicFixtures() {
  const [params, setParams] = useSearchParams();
  const [matches, setMatches] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [teams, setTeams] = useState([]);
  const [showFilters, setShowFilters] = useState(false);

  const page = parseInt(params.get("page") || "1", 10);
  const teamFilter = params.get("team") || "";

  useEffect(() => {
    listPublicTeams().then((r) => {
      const data = r.data;
      setTeams(Array.isArray(data) ? data : data.results || []);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const q = { page };
    if (teamFilter) q.team = teamFilter;
    listPublicFixtures(q)
      .then((r) => {
        const data = r.data;
        if (Array.isArray(data)) {
          setMatches(data);
          setCount(data.length);
        } else {
          setMatches(data.results || []);
          setCount(data.count || 0);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, teamFilter]);

  const totalPages = Math.max(1, Math.ceil(count / 20));

  const setParam = (key, val) => {
    const next = new URLSearchParams(params);
    if (val) next.set(key, val); else next.delete(key);
    next.delete("page");
    setParams(next);
  };

  const goPage = (p) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set("page", p); else next.delete("page");
    setParams(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Calendar size={20} className="text-blue-400" />
          <h1 className="text-2xl font-bold text-white">Fixtures</h1>
          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">{count}</span>
        </div>
        <button onClick={() => setShowFilters((v) => !v)} className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${teamFilter ? "border-blue-600 bg-blue-600/10 text-blue-400" : "border-slate-700 bg-slate-800 text-slate-400 hover:text-white"}`}>
          <Filter size={14} /> Filter {teamFilter && "(1)"}
        </button>
      </div>

      {showFilters && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-end gap-4">
            <div className="min-w-[160px]">
              <label className="mb-1 block text-xs text-slate-500">Team</label>
              <select value={teamFilter} onChange={(e) => setParam("team", e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-blue-600">
                <option value="">All Teams</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            {teamFilter && (
              <button onClick={() => setParam("team", "")} className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-400 hover:text-white">
                <X size={12} /> Clear
              </button>
            )}
          </div>
        </div>
      )}

      {matches.length === 0 ? (
        <EmptyStateBlock
          icon={Calendar}
          title="No Upcoming Fixtures"
          description="Scheduled public matches will appear here."
        />
      ) : (
        <div className="space-y-2">
          {matches.map((m) => <PublicMatchCard key={m.id} match={m} />)}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button onClick={() => goPage(page - 1)} disabled={page <= 1} className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-400 transition hover:text-white disabled:opacity-40 disabled:cursor-not-allowed">
            <ChevronLeft size={16} />
          </button>
          <span className="px-3 text-sm text-slate-400">Page <strong className="text-white">{page}</strong> of <strong className="text-white">{totalPages}</strong></span>
          <button onClick={() => goPage(page + 1)} disabled={page >= totalPages} className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-400 transition hover:text-white disabled:opacity-40 disabled:cursor-not-allowed">
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
