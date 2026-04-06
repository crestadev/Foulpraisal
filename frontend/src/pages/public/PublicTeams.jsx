/**
 * PublicTeams — Browsable grid of all public teams with search & pagination.
 */
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Users, Search } from "lucide-react";
import { listPublicTeams } from "../../api/publicApi";
import { PublicTeamCard, PublicPagination, EmptyStateBlock } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

export default function PublicTeams() {
  const { orgSlug } = usePublicOrg();
  const [sp, setSp] = useSearchParams();
  const [teams, setTeams] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(sp.get("q") || "");
  const page = Number(sp.get("page") || 1);
  const PAGE_SIZE = 24;

  useEffect(() => {
    if (!orgSlug) return;
    setLoading(true);
    listPublicTeams(orgSlug, { search: sp.get("q") || "", page, page_size: PAGE_SIZE })
      .then((r) => { setTeams(r.data.results ?? r.data); setCount(r.data.count ?? r.data.length); })
      .catch(() => { setTeams([]); setCount(0); })
      .finally(() => setLoading(false));
  }, [sp]);

  const total = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const go = (p) => { const n = new URLSearchParams(sp); n.set("page", p); setSp(n); };
  const search = (e) => { e.preventDefault(); const n = new URLSearchParams(); if (q.trim()) n.set("q", q.trim()); n.set("page", 1); setSp(n); };

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 dark:bg-blue-500/15">
          <Users size={16} className="text-blue-600 dark:text-blue-400" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">Teams</h1>
        {count > 0 && <span className="rounded-full bg-white/60 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700 backdrop-blur-sm dark:bg-slate-800/60 dark:text-slate-200">{count}</span>}

        <form onSubmit={search} className="ml-auto flex w-full max-w-xs">
          <div className="relative w-full">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search teams…"
              className="h-9 w-full rounded-xl border border-white/20 bg-white/30 pl-9 pr-3 text-sm text-slate-800 backdrop-blur-sm transition-shadow duration-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 dark:border-slate-700/30 dark:bg-slate-900/30 dark:text-white dark:placeholder:text-slate-500"
            />
          </div>
        </form>
      </div>

      {/* ── Grid ── */}
      {loading ? (
        <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>
      ) : teams.length === 0 ? (
        <EmptyStateBlock icon={Users} title="No teams found" description={sp.get("q") ? "Try different keywords" : "No public teams available."} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => <PublicTeamCard key={t.id} team={t} orgSlug={orgSlug} />)}
        </div>
      )}

      {/* ── Pagination ── */}
      <PublicPagination page={page} totalPages={total} count={count} onPageChange={go} />
    </div>
  );
}
