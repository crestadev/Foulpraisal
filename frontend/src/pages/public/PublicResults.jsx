/**
 * PublicResults — Completed public matches with filtering and pagination.
 */
import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Trophy, Filter, X } from "lucide-react";
import { listPublicResults, listPublicTeams } from "../../api/publicApi";
import { PublicMatchCard, PublicPagination, EmptyStateBlock } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

export default function PublicResults() {
  const { orgSlug } = usePublicOrg();
  const [params, setParams] = useSearchParams();
  const [matches, setMatches] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [teams, setTeams] = useState([]);
  const [showFilters, setShowFilters] = useState(false);

  const page = parseInt(params.get("page") || "1", 10);
  const teamFilter = params.get("team") || "";
  const dateFrom = params.get("from") || "";
  const dateTo = params.get("to") || "";

  useEffect(() => {
    if (!orgSlug) return;
    listPublicTeams(orgSlug).then((r) => {
      const data = r.data;
      setTeams(Array.isArray(data) ? data : data.results || []);
    }).catch(() => {});
  }, [orgSlug]);

  const load = useCallback(() => {
    if (!orgSlug) return;
    setLoading(true);
    const q = { page };
    if (teamFilter) q.team = teamFilter;
    if (dateFrom) q.from = dateFrom;
    if (dateTo) q.to = dateTo;
    listPublicResults(orgSlug, q)
      .then((r) => {
        const data = r.data;
        if (Array.isArray(data)) { setMatches(data); setCount(data.length); }
        else { setMatches(data.results || []); setCount(data.count || 0); }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, teamFilter, dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);

  /* Auto-refresh every 30s so newly completed matches appear */
  useEffect(() => {
    if (!orgSlug) return;
    const iv = setInterval(load, 30000);
    return () => clearInterval(iv);
  }, [orgSlug, load]);

  const totalPages = Math.max(1, Math.ceil(count / 20));
  const hasFilters = teamFilter || dateFrom || dateTo;

  const setParam = (key, val) => {
    const next = new URLSearchParams(params);
    if (val) next.set(key, val); else next.delete(key);
    next.delete("page");
    setParams(next);
  };

  const clearFilters = () => { setParams({}); };

  const goPage = (p) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set("page", p); else next.delete("page");
    setParams(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-yellow-500/10 dark:bg-yellow-500/15">
            <Trophy size={18} className="text-yellow-500 dark:text-yellow-400" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">Results</h1>
          <span className="rounded-full bg-white/60 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700 backdrop-blur-sm dark:bg-slate-800/60 dark:text-slate-200">{count}</span>
        </div>
        <button onClick={() => setShowFilters((v) => !v)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold backdrop-blur-sm transition ${hasFilters ? "border border-slate-200/30 bg-white/70 text-slate-800 shadow-sm dark:border-slate-600/30 dark:bg-slate-700 dark:text-white" : "border border-slate-200/20 bg-white/50 text-slate-700 hover:bg-white/70 dark:border-slate-600/20 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800/70"}`}>
          <Filter size={14} /> Filters {hasFilters && `(${[teamFilter, dateFrom, dateTo].filter(Boolean).length})`}
        </button>
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <div className="rounded-xl border border-slate-200/40 bg-white/40 p-4 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/40">
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-[160px]">
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Team</label>
              <select value={teamFilter} onChange={(e) => setParam("team", e.target.value)} className="w-full rounded-lg border border-white/20 bg-white/25 px-3 py-2 text-xs text-slate-700 outline-none backdrop-blur-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 dark:border-slate-700/25 dark:bg-slate-800/25 dark:text-slate-200 dark:focus:border-blue-500 dark:focus:ring-blue-500/20">
                <option value="">All Teams</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">From</label>
              <input type="date" value={dateFrom} onChange={(e) => setParam("from", e.target.value)} className="rounded-lg border border-white/20 bg-white/25 px-3 py-2 text-xs text-slate-700 outline-none backdrop-blur-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 dark:border-slate-700/25 dark:bg-slate-800/25 dark:text-slate-200 dark:focus:border-blue-500 dark:focus:ring-blue-500/20" />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">To</label>
              <input type="date" value={dateTo} onChange={(e) => setParam("to", e.target.value)} className="rounded-lg border border-white/20 bg-white/25 px-3 py-2 text-xs text-slate-700 outline-none backdrop-blur-sm transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 dark:border-slate-700/25 dark:bg-slate-800/25 dark:text-slate-200 dark:focus:border-blue-500 dark:focus:ring-blue-500/20" />
            </div>
            {hasFilters && (
              <button onClick={clearFilters} className="flex items-center gap-1 rounded-md px-3 py-1.5 text-xs text-slate-500 transition hover:text-slate-700 dark:text-slate-400 dark:hover:text-white">
                <X size={12} /> Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Match list */}
      {matches.length === 0 ? (
        <EmptyStateBlock icon={Trophy} title="No Results Yet" description="Completed public matches will appear here." />
      ) : (
        <div className="space-y-2.5">
          {matches.map((m) => <PublicMatchCard key={m.id} match={m} showDate orgSlug={orgSlug} />)}
        </div>
      )}

      {/* Pagination */}
      <PublicPagination page={page} totalPages={totalPages} count={count} onPageChange={goPage} />
    </div>
  );
}
