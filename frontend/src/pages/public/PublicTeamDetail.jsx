/**
 * PublicTeamDetail — Team profile with stats, form, and recent public matches.
 */
import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Trophy } from "lucide-react";
import { getPublicTeam } from "../../api/publicApi";
import { PublicTeamLogo, PublicMatchCard, PublicPagination } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

const FORM_COLOR = { W: "bg-green-500", D: "bg-yellow-500", L: "bg-red-500" };

const GLASS = "rounded-2xl border border-slate-200/40 bg-white/50 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/50";
const GLASS_SM = "rounded-xl border border-slate-200/40 bg-white/45 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/45";

export default function PublicTeamDetail() {
  const { id } = useParams();
  const { orgSlug } = usePublicOrg();
  const [team, setTeam] = useState(null);
  const [matches, setMatches] = useState([]);
  const [matchesCount, setMatchesCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [error, setError] = useState(null);
  const prefix = orgSlug ? `/${orgSlug}` : "";

  useEffect(() => {
    if (!orgSlug) return;
    setLoading(true);
    getPublicTeam(orgSlug, id, { page: 1 })
      .then((r) => {
        setTeam(r.data);
        setMatches(r.data.matches || []);
        setMatchesCount(r.data.matches_count || 0);
        setTotalPages(r.data.matches_total_pages || 1);
        setPage(1);
      })
      .catch(() => setError("Team not found."))
      .finally(() => setLoading(false));
  }, [orgSlug, id]);

  const goPage = (p) => {
    setMatchesLoading(true);
    setPage(p);
    getPublicTeam(orgSlug, id, { page: p })
      .then((r) => {
        setMatches(r.data.matches || []);
        setMatchesCount(r.data.matches_count || 0);
        setTotalPages(r.data.matches_total_pages || 1);
      })
      .finally(() => setMatchesLoading(false));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  if (error) return <div className="py-20 text-center"><p className="text-slate-400">{error}</p><Link to={`${prefix}/teams`} className="mt-4 inline-block text-blue-600 hover:underline dark:text-blue-400">← Teams</Link></div>;

  const stats = team.stats || {};
  const form = team.form || [];

  return (
    <div className="space-y-8">
      <Link to={`${prefix}/teams`} className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors duration-200 hover:text-slate-700 dark:hover:text-white"><ArrowLeft size={16} /> Teams</Link>

      {/* ── Profile ── */}
      <div className={`flex items-center gap-5 px-6 py-7 ${GLASS}`}>
        <PublicTeamLogo team={team} size={72} />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">{team.name}</h1>
          {team.short_name && <p className="text-sm text-slate-400 dark:text-slate-500">{team.short_name}</p>}
          {form.length > 0 && (
            <div className="mt-2.5 flex gap-1">
              {form.map((f, i) => (
                <span key={i} className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white shadow-sm ${FORM_COLOR[f] || "bg-slate-400 dark:bg-slate-600"}`}>{f}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Stats Grid ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          { label: "Matches", value: stats.total_matches },
          { label: "Wins", value: stats.wins, color: "text-green-600 dark:text-green-400" },
          { label: "Draws", value: stats.draws, color: "text-yellow-600 dark:text-yellow-400" },
          { label: "Losses", value: stats.losses, color: "text-red-600 dark:text-red-400" },
          { label: "GF", value: stats.goals_for },
          { label: "GA", value: stats.goals_against },
          { label: "Yellows", value: stats.yellow_cards, emoji: "🟨" },
          { label: "Reds", value: stats.red_cards, emoji: "🟥" },
        ].map((s) => (
          <div key={s.label} className={`p-3 text-center transition-all duration-200 hover:-translate-y-[1px] hover:shadow-lg ${GLASS_SM}`}>
            <p className={`text-xl font-bold tabular-nums ${s.color || "text-slate-800 dark:text-white"}`}>{s.emoji || ""}{s.value ?? 0}</p>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      {/* ── Matches ── */}
      {(matches.length > 0 || matchesCount > 0) && (
        <div>
        <h2 className="mb-3 flex items-center gap-2 border-b-2 border-blue-500 pb-0.5 text-lg font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/80 shadow-md backdrop-blur-sm dark:bg-slate-800/80">
            <Trophy size={14} className="text-blue-600 dark:text-blue-400" />
            </div>
            Public Matches
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">{matchesCount}</span>
          </h2>
          <div className={`space-y-2.5 transition-opacity ${matchesLoading ? "opacity-50" : ""}`}>
            {matches.map((m) => <PublicMatchCard key={m.id} match={m} showDate showStatus orgSlug={orgSlug} />)}
          </div>
          <PublicPagination page={page} totalPages={totalPages} count={matchesCount} onPageChange={goPage} />
        </div>
      )}
    </div>
  );
}
