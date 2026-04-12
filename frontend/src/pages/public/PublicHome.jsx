/**
 * PublicHome — Polished home page with hero, live, results, upcoming, featured teams.
 */
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Radio, Trophy, Calendar, Users } from "lucide-react";
import { getPublicHome } from "../../api/publicApi";
import { PublicMatchCard, PublicTeamCard, PublicSectionHeader, EmptyStateBlock } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

export default function PublicHome() {
  const { orgSlug, org } = usePublicOrg();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const prefix = `/${orgSlug}`;

  useEffect(() => {
    if (!orgSlug) return;
    const load = () => getPublicHome(orgSlug).then((r) => setData(r.data)).catch(() => {}).finally(() => setLoading(false));
    load();
    const iv = setInterval(load, 30000);
    return () => clearInterval(iv);
  }, [orgSlug]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (q.trim()) navigate(`${prefix}/search?q=${encodeURIComponent(q.trim())}`);
  };

  if (loading) {
    return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  }

  const { live = [], results = [], upcoming = [], featured_teams = [], counts = {} } = data || {};

  return (
    <div className="space-y-10">
      {/* ── Hero (no box — floats over background) ── */}
      <section className="px-2 pb-4 pt-8 text-center sm:pt-14">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)] sm:text-5xl">
          Football Scores &amp; Live Matches
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-base font-medium text-slate-700 [text-shadow:_0_1px_4px_rgb(255_255_255_/_50%)] dark:text-white/80 dark:[text-shadow:_0_1px_4px_rgb(0_0_0_/_30%)] sm:text-lg">
          Browse live matches, results, fixtures, and team stats{org ? ` — ${org.name}` : ""}.
        </p>

        {/* Search bar */}
        <form onSubmit={handleSearch} className="mx-auto mt-8 flex max-w-md overflow-hidden rounded-full border border-slate-200/40 bg-white/50 shadow-lg shadow-black/[0.05] backdrop-blur-md transition-shadow duration-300 focus-within:shadow-xl focus-within:shadow-blue-500/[0.08] dark:border-slate-600/40 dark:bg-slate-800/50 dark:shadow-black/20 dark:focus-within:shadow-blue-500/10">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search teams or matches..."
              className="w-full bg-transparent py-3.5 pl-11 pr-3 text-sm text-slate-700 placeholder-slate-400 outline-none dark:text-white dark:placeholder-slate-500"
            />
          </div>
          <button
            type="submit"
            className="m-1.5 rounded-full bg-blue-600 px-6 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition-all duration-200 hover:bg-blue-500 hover:shadow-lg hover:shadow-blue-600/30 active:scale-[0.97]"
          >
            Search
          </button>
        </form>

        {/* Stats row */}
        <div className="mt-7 flex flex-wrap justify-center gap-6 text-sm">
          {[
            { count: counts.live || 0, label: "Live Now", accent: "text-red-500 dark:text-red-400", bg: "bg-red-500/10 dark:bg-red-500/15" },
            { count: counts.total_matches || 0, label: "Matches", accent: "text-blue-600 dark:text-blue-400", bg: "bg-blue-500/10 dark:bg-blue-500/15" },
            { count: counts.total_teams || 0, label: "Teams", accent: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/10 dark:bg-emerald-500/15" },
          ].map((s) => (
            <div key={s.label} className={`flex items-center gap-2 rounded-full border border-slate-200/60 bg-white/70 px-5 py-2.5 shadow-sm backdrop-blur-lg dark:border-slate-600/60 dark:bg-slate-800/70 ${s.bg}`}>
              <span className={`text-xl font-bold tabular-nums ${s.accent}`}>{s.count}</span>
              <span className="font-semibold text-slate-800 dark:text-white">{s.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── Live Now ── */}
      {live.length > 0 && (
        <section>
          <PublicSectionHeader icon={Radio} title="Live Now" count={counts.live} linkTo={`${prefix}/live`} linkLabel="All Live" />
          <div className="space-y-2.5">{live.map((m) => <PublicMatchCard key={m.id} match={m} showLive orgSlug={orgSlug} />)}</div>
        </section>
      )}

      {/* ── Recent Results ── */}
      {results.length > 0 && (
        <section>
          <PublicSectionHeader icon={Trophy} title="Recent Results" linkTo={`${prefix}/results`} />
          <div className="space-y-2.5">{results.map((m) => <PublicMatchCard key={m.id} match={m} orgSlug={orgSlug} />)}</div>
        </section>
      )}

      {/* ── Upcoming ── */}
      {upcoming.length > 0 && (
        <section>
          <PublicSectionHeader icon={Calendar} title="Upcoming Matches" linkTo={`${prefix}/fixtures`} />
          <div className="space-y-2.5">{upcoming.map((m) => <PublicMatchCard key={m.id} match={m} orgSlug={orgSlug} />)}</div>
        </section>
      )}

      {/* ── Featured Teams ── */}
      {featured_teams.length > 0 && (
        <section>
          <PublicSectionHeader icon={Users} title="Featured Teams" linkTo={`${prefix}/teams`} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {featured_teams.map((t) => <PublicTeamCard key={t.id} team={t} compact orgSlug={orgSlug} />)}
          </div>
        </section>
      )}

      {/* ── Empty State ── */}
      {!live.length && !results.length && !upcoming.length && !featured_teams.length && (
        <EmptyStateBlock
          icon={Trophy}
          title="No Public Matches Yet"
          description="Published matches and teams will appear here."
        />
      )}
    </div>
  );
}
