/**
 * TeamAnalytics — V1 team performance dashboard.
 * Reads real saved match data via the /api/teams/<id>/analytics/ endpoint.
 */
import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Loader2,
  Trophy,
  Target,
  ShieldAlert,
  ArrowRightLeft,
  BarChart3,
  Swords,
  Home,
  Plane,
  ExternalLink,
  AlertTriangle,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import MatchSourceBadge from "../shared/MatchSourceBadge";
import { getTeamAnalytics } from "../../api/teams";

const HISTORY_PAGE_SIZE = 5;

/* ── Form badge (small) ── */
function FormBadge({ result }) {
  const cfg = {
    W: "bg-green-500 text-white",
    D: "bg-yellow-400 text-yellow-900",
    L: "bg-red-500 text-white",
  }[result] || "bg-slate-300 text-slate-600";
  return (
    <span className={`inline-flex h-6 w-6 items-center justify-center rounded text-[10px] font-black ${cfg}`}>
      {result}
    </span>
  );
}

/* ── Form entry with match context ── */
function FormEntry({ entry, onClick }) {
  const cfg = {
    W: { bg: "bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-800/50", text: "text-green-700 dark:text-green-400" },
    D: { bg: "bg-yellow-50 border-yellow-200 dark:bg-yellow-900/20 dark:border-yellow-800/50", text: "text-yellow-700 dark:text-yellow-400" },
    L: { bg: "bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800/50", text: "text-red-700 dark:text-red-400" },
  }[entry.result] || { bg: "bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700", text: "text-slate-500" };

  return (
    <button
      onClick={() => onClick?.(entry.match_id)}
      className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 transition hover:opacity-80 ${cfg.bg}`}
    >
      <FormBadge result={entry.result} />
      <div className="min-w-0 text-left">
        <p className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
          vs {entry.opponent}
        </p>
        <p className={`text-xs font-bold tabular-nums ${cfg.text}`}>
          {entry.goals_scored} – {entry.goals_conceded}
        </p>
      </div>
    </button>
  );
}

/* ── Form summary text — readable form-specific counts ── */
function FormSummaryText({ form = [] }) {
  const wins = form.filter((r) => r === "W").length;
  const draws = form.filter((r) => r === "D").length;
  const losses = form.filter((r) => r === "L").length;
  const parts = [];
  if (wins > 0) parts.push(<span key="w" className="text-green-600 dark:text-green-400">{wins} {wins === 1 ? "Win" : "Wins"}</span>);
  if (draws > 0) parts.push(<span key="d" className="text-yellow-600 dark:text-yellow-400">{draws} {draws === 1 ? "Draw" : "Draws"}</span>);
  if (losses > 0) parts.push(<span key="l" className="text-red-600 dark:text-red-400">{losses} {losses === 1 ? "Loss" : "Losses"}</span>);
  if (parts.length === 0) return null;
  return (
    <span className="ml-2 inline-flex items-center gap-1.5 text-xs font-medium">
      {parts.map((p, i) => (
        <span key={i} className="inline-flex items-center gap-0.5">
          {i > 0 && <span className="text-slate-300 dark:text-slate-600">•</span>}
          {p}
        </span>
      ))}
    </span>
  );
}

/* ── Stat card ── */
function Stat({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${accent || "bg-slate-100 dark:bg-slate-700"}`}>
        <Icon size={16} className="text-slate-500 dark:text-slate-400" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
        <p className="text-lg font-bold text-slate-800 dark:text-slate-100 leading-tight">{value}</p>
        {sub && <p className="text-[10px] text-slate-400 dark:text-slate-500">{sub}</p>}
      </div>
    </div>
  );
}

export default function TeamAnalytics({ teamId }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!teamId) return;
    setLoading(true);
    getTeamAnalytics(teamId)
      .then(({ data: d }) => setData(d))
      .catch(() => setError("Failed to load analytics."))
      .finally(() => setLoading(false));
  }, [teamId]);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 size={24} className="animate-spin text-blue-600" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 py-12">
        <AlertTriangle size={24} className="text-slate-300 dark:text-slate-600" />
        <p className="text-xs text-slate-400">{error}</p>
      </div>
    );
  }
  if (!data || data.overview.played === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-14 text-center">
        <BarChart3 size={32} className="text-slate-300 dark:text-slate-600" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No match data yet</p>
        <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm">
          Analytics will appear once this team has saved matches with recorded events.
        </p>
      </div>
    );
  }

  const ov = data.overview;
  const ha = data.home_away;
  const matches = data.matches || [];

  return (
    <div className="space-y-6">

      {/* ── Overview Stats ── */}
      <div>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Overview
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat icon={Swords} label="Played" value={ov.played} />
          <Stat icon={Trophy} label="Wins" value={ov.wins} accent="bg-green-100 dark:bg-green-900/30" />
          <Stat icon={Target} label="Goals" value={`${ov.goals_scored} / ${ov.goals_conceded}`} sub="Scored / Conceded" />
          <Stat icon={ShieldAlert} label="Cards" value={`${ov.yellow_cards}Y ${ov.red_cards}R`} sub={`Avg ${data.avg_cards_per_match}/match`} />
          <Stat icon={ArrowRightLeft} label="Subs" value={ov.subs} />
        </div>
      </div>

      {/* ── Last 5 Form ── */}
      {data.form.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
            Last {data.form.length} Matches Form
          </h3>
          {data.form_detail?.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {data.form_detail.map((entry, i) => (
                <FormEntry key={i} entry={entry} onClick={(id) => navigate(`/matches/${id}`)} />
              ))}
              <FormSummaryText form={data.form} />
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {data.form.map((r, i) => (
                <FormBadge key={i} result={r} />
              ))}
              <FormSummaryText form={data.form} />
            </div>
          )}
        </div>
      )}

      {/* ── Home / Away Split ── */}
      {(ha.home_played > 0 || ha.away_played > 0) && (
        <div>
          <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
            Home / Away Split
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat icon={Home} label="Home Matches" value={ha.home_played} />
            <Stat icon={Plane} label="Away Matches" value={ha.away_played} />
            <Stat icon={Target} label="Home Goals" value={`${ha.home_goals_for} / ${ha.home_goals_against}`} sub="For / Against" />
            <Stat icon={Target} label="Away Goals" value={`${ha.away_goals_for} / ${ha.away_goals_against}`} sub="For / Against" />
          </div>
        </div>
      )}

      {/* ── Discipline Summary — only if there are actual cards ── */}
      {(ov.yellow_cards > 0 || ov.red_cards > 0) && (
      <div>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Discipline
        </h3>
        <div className="grid grid-cols-3 gap-3">
          <Stat icon={AlertTriangle} label="Yellow Cards" value={ov.yellow_cards} accent="bg-yellow-100 dark:bg-yellow-900/30" />
          <Stat icon={ShieldAlert} label="Red Cards" value={ov.red_cards} accent="bg-red-100 dark:bg-red-900/30" />
          <Stat icon={BarChart3} label="Avg Cards/Match" value={data.avg_cards_per_match} />
        </div>
      </div>
      )}

      {/* ── Recent Match History ── */}
      <MatchHistorySection matches={matches} navigate={navigate} />
    </div>
  );
}

/* ── Match History with search, source filter, and pagination ── */
function MatchHistorySection({ matches, navigate }) {
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [page, setPage] = useState(1);

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [search, sourceFilter]);

  const filtered = useMemo(() => {
    let list = matches;
    if (sourceFilter !== "all") list = list.filter((m) => (m.source_type || "upload") === sourceFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((m) =>
        [m.opponent, m.title, m.date].some((f) => (f || "").toLowerCase().includes(q))
      );
    }
    return list;
  }, [matches, search, sourceFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * HISTORY_PAGE_SIZE, safePage * HISTORY_PAGE_SIZE);

  return (
    <div>
      <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
        Match History
      </h3>

      {/* Search + source filter */}
      {matches.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search matches…"
              className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 w-48 dark:border-slate-600/60 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500"
            />
          </div>
          {["all", "upload", "live"].map((key) => (
            <button
              key={key}
              onClick={() => setSourceFilter(key)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition ${
                sourceFilter === key
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600"
              }`}
            >
              {key === "all" ? "All" : key === "upload" ? "Uploaded" : "Live Source"}
            </button>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 overflow-hidden">
        {matches.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-400">No matches</p>
        ) : filtered.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-400">No matches match your search</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700">
            {paged.map((m) => (
              <button
                key={m.match_id}
                onClick={() => navigate(`/matches/${m.match_id}`)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-700/50"
              >
                {m.result ? (
                  <FormBadge result={m.result} />
                ) : (
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-slate-200 text-[10px] font-bold text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                    —
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                    {m.title || `vs ${m.opponent}`}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {m.opponent && m.title ? `vs ${m.opponent} • ` : ""}
                    {new Date(m.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    {m.role && <span className="ml-1.5 font-medium">({m.role === "home" ? "Home" : "Away"})</span>}
                  </p>
                </div>

                {m.has_events ? (
                  <span className="text-sm font-bold tabular-nums text-slate-700 dark:text-slate-200">
                    {m.goals_scored} – {m.goals_conceded}
                  </span>
                ) : (
                  <span className="text-xs text-slate-300 dark:text-slate-600">No events</span>
                )}

                <MatchSourceBadge sourceType={m.source_type} size="xs" />

                <ExternalLink size={13} className="shrink-0 text-slate-300 dark:text-slate-600" />
              </button>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 dark:border-slate-700">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-blue-600 disabled:opacity-40 disabled:pointer-events-none dark:text-slate-400"
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {safePage} / {totalPages}
            </span>
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-blue-600 disabled:opacity-40 disabled:pointer-events-none dark:text-slate-400"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
