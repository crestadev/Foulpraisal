/**
 * PublicHome — LiveScore-inspired home page with live, results, upcoming, and featured teams.
 */
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Radio, Trophy, Calendar, Users } from "lucide-react";
import { getPublicHome } from "../../api/publicApi";
import { PublicMatchCard, PublicTeamCard, PublicSectionHeader, EmptyStateBlock } from "../../components/public";

/* ── Main Page ────────────────────────────────────────────────────── */

export default function PublicHome() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    getPublicHome().then((r) => setData(r.data)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  if (loading) {
    return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  }

  const { live = [], results = [], upcoming = [], featured_teams = [], counts = {} } = data || {};

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-blue-950/60 via-slate-900 to-slate-900 px-6 py-12 text-center sm:py-16">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(59,130,246,0.08),transparent_70%)]" />
        <div className="relative">
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Football Scores &amp; Live Matches</h1>
          <p className="mt-3 text-slate-400">Browse live matches, results, fixtures, and team stats — powered by Foulpraisal.</p>
          <form onSubmit={handleSearch} className="mx-auto mt-6 flex max-w-md overflow-hidden rounded-xl border border-slate-700 bg-slate-800/80">
            <div className="relative flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search teams or matches..." className="w-full bg-transparent py-3 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none" />
            </div>
            <button type="submit" className="bg-blue-600 px-5 text-sm font-semibold text-white transition hover:bg-blue-500">Search</button>
          </form>
          <div className="mt-5 flex flex-wrap justify-center gap-4 text-sm text-slate-400">
            <span><strong className="text-white">{counts.live || 0}</strong> Live Now</span>
            <span className="text-slate-700">•</span>
            <span><strong className="text-white">{counts.total_matches || 0}</strong> Matches</span>
            <span className="text-slate-700">•</span>
            <span><strong className="text-white">{counts.total_teams || 0}</strong> Teams</span>
          </div>
        </div>
      </section>

      {/* Live Now */}
      {live.length > 0 && (
        <section>
          <PublicSectionHeader icon={Radio} title="Live Now" count={counts.live} linkTo="/live" linkLabel="All Live" />
          <div className="space-y-2">{live.map((m) => <PublicMatchCard key={m.id} match={m} showLive />)}</div>
        </section>
      )}

      {/* Recent Results */}
      {results.length > 0 && (
        <section>
          <PublicSectionHeader icon={Trophy} title="Recent Results" linkTo="/results" />
          <div className="space-y-2">{results.map((m) => <PublicMatchCard key={m.id} match={m} />)}</div>
        </section>
      )}

      {/* Upcoming */}
      {upcoming.length > 0 && (
        <section>
          <PublicSectionHeader icon={Calendar} title="Upcoming Matches" linkTo="/fixtures" />
          <div className="space-y-2">{upcoming.map((m) => <PublicMatchCard key={m.id} match={m} />)}</div>
        </section>
      )}

      {/* Featured Teams */}
      {featured_teams.length > 0 && (
        <section>
          <PublicSectionHeader icon={Users} title="Featured Teams" linkTo="/teams" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {featured_teams.map((t) => <PublicTeamCard key={t.id} team={t} compact />)}
          </div>
        </section>
      )}

      {/* Empty */}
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
