/**
 * PublicSearch — Global search page for teams + matches.
 */
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Search as SearchIcon, Film, Users } from "lucide-react";
import { searchPublic } from "../../api/publicApi";
import { PublicMatchCard, PublicTeamCard, EmptyStateBlock } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

const GLASS = "rounded-2xl border border-slate-200/40 bg-white/45 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/45";

export default function PublicSearch() {
  const { orgSlug } = usePublicOrg();
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState({ teams: [], matches: [] });
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState(sp.get("q") || "");

  const query = sp.get("q") || "";

  useEffect(() => {
    if (!query) { setData({ teams: [], matches: [] }); return; }
    setLoading(true);
    searchPublic(orgSlug, query)
      .then((r) => setData(r.data))
      .catch(() => setData({ teams: [], matches: [] }))
      .finally(() => setLoading(false));
  }, [query]);

  const submit = (e) => { e.preventDefault(); const n = new URLSearchParams(); if (q.trim()) n.set("q", q.trim()); setSp(n); };
  const hasResults = data.teams.length > 0 || data.matches.length > 0;

  return (
    <div className="space-y-8">
      {/* ── Search Bar ── */}
      <form onSubmit={submit} className="relative">
        <SearchIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search matches, teams…"
          autoFocus
          className={`h-12 w-full pl-11 pr-4 text-sm text-slate-800 transition-shadow duration-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 dark:text-white dark:placeholder:text-slate-500 ${GLASS}`}
        />
      </form>

      {/* ── Loading ── */}
      {loading && (
        <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>
      )}

      {/* ── Results ── */}
      {!loading && query && !hasResults && (
        <EmptyStateBlock icon={SearchIcon} title="No results" description={`Nothing matched "${query}".`} />
      )}

      {/* Teams */}
      {data.teams.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 border-b-2 border-blue-500 pb-0.5 text-lg font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/80 shadow-md backdrop-blur-sm dark:bg-slate-800/80">
              <Users size={14} className="text-blue-600 dark:text-blue-400" />
            </div>
            Teams
            <span className="text-[10px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">{data.teams.length}</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.teams.map((t) => <PublicTeamCard key={t.id} team={t} orgSlug={orgSlug} />)}
          </div>
        </section>
      )}

      {/* Matches */}
      {data.matches.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 border-b-2 border-blue-500 pb-0.5 text-lg font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/80 shadow-md backdrop-blur-sm dark:bg-slate-800/80">
              <Film size={14} className="text-blue-600 dark:text-blue-400" />
            </div>
            Matches
            <span className="text-[10px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">{data.matches.length}</span>
          </h2>
          <div className="space-y-2.5">
            {data.matches.map((m) => <PublicMatchCard key={m.id} match={m} showDate showStatus orgSlug={orgSlug} />)}
          </div>
        </section>
      )}
    </div>
  );
}
