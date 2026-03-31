/**
 * PublicTeams — Browse teams that appear in public matches with search and pagination.
 */
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Users, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { listPublicTeams } from "../../api/publicApi";
import { PublicTeamCard, EmptyStateBlock } from "../../components/public";

export default function PublicTeams() {
  const [params, setParams] = useSearchParams();
  const [teams, setTeams] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const query = params.get("search") || "";
  const page = parseInt(params.get("page") || "1", 10);

  useEffect(() => {
    setLoading(true);
    const q = { page };
    if (query) q.search = query;
    listPublicTeams(q)
      .then((r) => {
        const data = r.data;
        if (Array.isArray(data)) {
          setTeams(data);
          setCount(data.length);
        } else {
          setTeams(data.results || []);
          setCount(data.count || 0);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [query, page]);

  const totalPages = Math.max(1, Math.ceil(count / 20));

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
          <Users size={20} className="text-blue-400" />
          <h1 className="text-2xl font-bold text-white">Teams</h1>
          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">{count}</span>
        </div>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            defaultValue={query}
            onChange={(e) => {
              const v = e.target.value.trim();
              const next = new URLSearchParams(params);
              if (v) next.set("search", v); else next.delete("search");
              next.delete("page");
              setParams(next);
            }}
            placeholder="Search teams..."
            className="w-48 rounded-lg border border-slate-700 bg-slate-800 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {teams.length === 0 ? (
        <EmptyStateBlock
          icon={Users}
          title="No Teams Found"
          description="Teams from published matches will appear here."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((t) => <PublicTeamCard key={t.id} team={t} />)}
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
