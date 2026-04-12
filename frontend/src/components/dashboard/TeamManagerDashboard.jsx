/**
 * Team Manager Dashboard — focused on assigned teams, their matches and rosters.
 * Includes aggregate stats, form chart, and upcoming schedule.
 */
import { useEffect, useState, useCallback, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listTeams, getBulkTeamAnalytics } from "../../api/teams";
import { listMatches } from "../../api/matches";
import {
  UsersRound, ArrowRight, Film, Users, ShieldCheck,
  Trophy, Swords, Target, ShieldAlert, Calendar,
  TrendingUp, Clock, BarChart3, Loader2,
} from "lucide-react";
import useAuth from "../../hooks/useAuth";
import useAccess from "../../hooks/useAccess";

/* ── Tiny bar chart (pure CSS, no library) ── */
function MiniBarChart({ data, maxVal, colorFn }) {
  const max = maxVal || Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex items-end gap-1" style={{ height: 64 }}>
      {data.map((d, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-0.5">
          <div
            className={`w-full min-w-[6px] rounded-t ${colorFn?.(d) || "bg-blue-500"}`}
            style={{ height: `${Math.max((d.value / max) * 56, 2)}px` }}
            title={`${d.label}: ${d.value}`}
          />
          <span className="text-[8px] text-slate-400 dark:text-slate-500 truncate w-full text-center">
            {d.label}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── Donut chart (SVG) ── */
function DonutChart({ wins, draws, losses, size = 80 }) {
  const total = wins + draws + losses;
  if (total === 0) return null;
  const r = 30, c = 2 * Math.PI * r;
  const wPct = wins / total, dPct = draws / total;
  const wLen = wPct * c, dLen = dPct * c, lLen = c - wLen - dLen;
  const winRate = Math.round((wins / total) * 100);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="#22c55e" strokeWidth="8"
          strokeDasharray={`${wLen} ${c - wLen}`} strokeDashoffset="0" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="#eab308" strokeWidth="8"
          strokeDasharray={`${dLen} ${c - dLen}`} strokeDashoffset={`${-wLen}`} />
        <circle cx="40" cy="40" r={r} fill="none" stroke="#ef4444" strokeWidth="8"
          strokeDasharray={`${lLen} ${c - lLen}`} strokeDashoffset={`${-(wLen + dLen)}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-bold text-slate-800 dark:text-white">{winRate}%</span>
        <span className="text-[8px] text-slate-400">win rate</span>
      </div>
    </div>
  );
}

/* ── Form badge ── */
function FormBadge({ result }) {
  const cfg = {
    W: "bg-green-500 text-white",
    D: "bg-yellow-400 text-yellow-900",
    L: "bg-red-500 text-white",
  }[result] || "bg-slate-300 text-slate-600";
  return (
    <span className={`inline-flex h-7 w-7 items-center justify-center rounded text-[11px] font-black ${cfg}`}>
      {result}
    </span>
  );
}

/* ── Stat card ── */
function StatCard({ icon: Icon, label, value, sub, accent, iconColor }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
      <div className="flex items-center gap-2.5">
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${accent || "bg-slate-100 dark:bg-slate-700"}`}>
          <Icon size={15} className={iconColor || "text-slate-500 dark:text-slate-400"} />
        </div>
        <div className="min-w-0">
          <p className="text-lg font-bold text-slate-800 dark:text-slate-100 leading-none">{value}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{label}</p>
        </div>
      </div>
      {sub && <p className="mt-1.5 text-[10px] text-slate-400 dark:text-slate-500">{sub}</p>}
    </div>
  );
}

export default function TeamManagerDashboard() {
  const { user } = useAuth();
  const { managedTeamIds } = useAccess();
  const navigate = useNavigate();
  const [teams, setTeams] = useState([]);
  const [matches, setMatches] = useState([]);
  const [analyticsMap, setAnalyticsMap] = useState({});
  const [loading, setLoading] = useState(true);        // core data (teams + matches)
  const [analyticsLoading, setAnalyticsLoading] = useState(false); // secondary

  // Phase 1: load teams + upcoming matches fast — unblock the page
  const fetchCore = useCallback(async () => {
    try {
      const teamParams = managedTeamIds?.length ? { ids: managedTeamIds.join(",") } : undefined;
      const matchFilters = {
        status: "scheduled,live",
        ...(managedTeamIds?.length ? { team_ids: managedTeamIds.join(",") } : {}),
        limit: "10",
      };
      const [teamsRes, matchesRes] = await Promise.all([
        listTeams(teamParams),
        listMatches("all", matchFilters),
      ]);
      setTeams(teamsRes.data || []);
      setMatches(matchesRes.data?.results || matchesRes.data || []);
      return teamsRes.data || [];
    } catch { return []; }
  }, [managedTeamIds]);

  // Phase 2: load analytics in background via single bulk request
  const fetchAnalytics = useCallback(async (allTeams) => {
    const idSet = new Set(managedTeamIds || []);
    const managed = allTeams.filter((t) => idSet.has(t.id));
    if (managed.length === 0) return;
    setAnalyticsLoading(true);
    try {
      const { data } = await getBulkTeamAnalytics(managed.map((t) => t.id));
      // data is {teamId: analyticsObj, ...}
      const map = {};
      Object.entries(data).forEach(([id, analytics]) => {
        if (analytics) map[Number(id)] = analytics;
      });
      setAnalyticsMap(map);
    } catch {}
    setAnalyticsLoading(false);
  }, [managedTeamIds]);

  useEffect(() => {
    let cancelled = false;
    fetchCore()
      .then((allTeams) => {
        if (!cancelled) {
          setLoading(false);
          // kick off analytics in background
          fetchAnalytics(allTeams);
        }
      })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [fetchCore, fetchAnalytics]);

  // Filter to only show managed teams
  const myTeams = useMemo(() => {
    if (!managedTeamIds || managedTeamIds.length === 0) return teams;
    const idSet = new Set(managedTeamIds);
    return teams.filter((t) => idSet.has(t.id));
  }, [teams, managedTeamIds]);

  // Aggregate stats across all managed teams
  const aggregate = useMemo(() => {
    const agg = { played: 0, wins: 0, draws: 0, losses: 0, goalsScored: 0, goalsConceded: 0, yellows: 0, reds: 0 };
    Object.values(analyticsMap).forEach((a) => {
      if (!a?.overview) return;
      agg.played += a.overview.played || 0;
      agg.wins += a.overview.wins || 0;
      agg.draws += a.overview.draws || 0;
      agg.losses += a.overview.losses || 0;
      agg.goalsScored += a.overview.goals_scored || 0;
      agg.goalsConceded += a.overview.goals_conceded || 0;
      agg.yellows += a.overview.yellow_cards || 0;
      agg.reds += a.overview.red_cards || 0;
    });
    return agg;
  }, [analyticsMap]);

  // Upcoming matches (scheduled/live)
  const upcomingMatches = useMemo(() => {
    return matches
      .filter((m) => ["scheduled", "live"].includes(m.status))
      .sort((a, b) => new Date(a.scheduled_kickoff || a.created_at) - new Date(b.scheduled_kickoff || b.created_at))
      .slice(0, 5);
  }, [matches]);

  // Per-team goal bars
  const teamGoalBars = useMemo(() => {
    return myTeams
      .map((t) => {
        const a = analyticsMap[t.id];
        return {
          label: t.short_name || t.name?.slice(0, 6) || "?",
          value: a?.overview?.goals_scored || 0,
          name: t.name,
        };
      })
      .filter((d) => d.value > 0);
  }, [myTeams, analyticsMap]);

  // Combined form from all teams (last 10)
  const combinedForm = useMemo(() => {
    const all = [];
    Object.entries(analyticsMap).forEach(([, a]) => {
      if (a?.form_detail) all.push(...a.form_detail);
      else if (a?.form) a.form.forEach((r) => all.push({ result: r }));
    });
    return all.slice(-10);
  }, [analyticsMap]);

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            {user?.organization_logo && (
              <img src={user.organization_logo} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-600" />
            )}
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Welcome back, {user?.first_name || user?.username}
              </h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {user?.organization_name || "Your team management workspace"}
                {myTeams.length > 0 && <> &middot; {myTeams.length} team{myTeams.length !== 1 ? "s" : ""}</>}
              </p>
            </div>
          </div>
        </div>
        <Link to="/app/teams" className="btn-primary shrink-0 px-4 py-2 text-sm">
          <UsersRound size={15} /> View My Teams
        </Link>
      </section>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 size={28} className="animate-spin text-blue-600" />
        </div>
      ) : (
      <>
      {/* ── Upcoming Matches (show first — most actionable) ── */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
            <Calendar size={16} className="text-slate-400" /> Upcoming Fixtures
            {upcomingMatches.length > 0 && <span className="text-[11px] font-normal text-slate-400">{upcomingMatches.length}</span>}
          </h2>
          {upcomingMatches.length > 0 && (
            <Link to="/app/matches" className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400">
              View all <ArrowRight size={12} />
            </Link>
          )}
        </div>
        {upcomingMatches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-800/40 py-8 text-center">
            <Calendar size={24} className="mx-auto text-slate-300 dark:text-slate-600" />
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No upcoming fixtures</p>
            <p className="text-xs text-slate-400 dark:text-slate-500">Scheduled matches will appear here.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {upcomingMatches.map((m) => (
              <Link
                key={m.id}
                to={`/app/matches/${m.id}`}
                className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 transition hover:shadow-sm hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-600"
              >
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                  m.status === "live"
                    ? "bg-red-100 dark:bg-red-900/30"
                    : "bg-blue-100 dark:bg-blue-900/30"
                }`}>
                  {m.status === "live" ? (
                    <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" /><span className="inline-flex h-2.5 w-2.5 rounded-full bg-red-500" /></span>
                  ) : (
                    <Clock size={14} className="text-blue-600 dark:text-blue-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800 dark:text-white truncate">
                    {m.title || `${m.home_team_name || m.team_1_name || "TBA"} vs ${m.away_team_name || m.team_2_name || "TBA"}`}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {m.scheduled_kickoff
                      ? new Date(m.scheduled_kickoff).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                      : "No kickoff set"}
                    {m.competition && ` · ${m.competition}`}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    m.status === "live"
                      ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                      : "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                  }`}>
                    {m.status === "live" ? "LIVE" : "Scheduled"}
                  </span>
                  {m.status !== "live" && m.scheduled_kickoff && new Date(m.scheduled_kickoff) < new Date() && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 dark:bg-orange-900/30 px-1.5 py-0.5 text-[10px] font-semibold text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800/60">
                      <Clock size={9} /> Overdue
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ── Analytics section (loads in background) ── */}
      {analyticsLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-6 dark:border-slate-700 dark:bg-slate-800">
          <Loader2 size={14} className="animate-spin text-blue-500" />
          <span className="text-xs text-slate-400">Loading performance data…</span>
        </div>
      ) : aggregate.played > 0 && (
      <>
      {/* ── Aggregate Stats ── */}
        <section>
          <h2 className="mb-3 text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
            <BarChart3 size={15} className="text-slate-400" /> Performance Overview
            <span className="text-[11px] font-normal text-slate-400">{aggregate.played} matches</span>
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatCard icon={Swords} label="Played" value={aggregate.played} sub={`${aggregate.wins}W ${aggregate.draws}D ${aggregate.losses}L`} accent="bg-blue-100 dark:bg-blue-900/30" iconColor="text-blue-600 dark:text-blue-400" />
            <StatCard icon={Trophy} label="Wins" value={aggregate.wins} accent="bg-green-100 dark:bg-green-900/30" iconColor="text-green-600 dark:text-green-400" />
            <StatCard icon={Target} label="Goals" value={`${aggregate.goalsScored} / ${aggregate.goalsConceded}`} sub="Scored / Conceded" accent="bg-amber-100 dark:bg-amber-900/30" iconColor="text-amber-600 dark:text-amber-400" />
            <StatCard icon={ShieldAlert} label="Cards" value={`${aggregate.yellows}Y ${aggregate.reds}R`} accent="bg-red-100 dark:bg-red-900/30" iconColor="text-red-600 dark:text-red-400" />
            <StatCard icon={TrendingUp} label="Goal Diff" value={aggregate.goalsScored - aggregate.goalsConceded > 0 ? `+${aggregate.goalsScored - aggregate.goalsConceded}` : aggregate.goalsScored - aggregate.goalsConceded} accent={aggregate.goalsScored >= aggregate.goalsConceded ? "bg-green-100 dark:bg-green-900/30" : "bg-red-100 dark:bg-red-900/30"} iconColor={aggregate.goalsScored >= aggregate.goalsConceded ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"} />
          </div>
        </section>

      {/* ── Charts row: Donut + Form + Goals (goals only for multi-team) ── */}
        <section className={`grid gap-3 ${myTeams.length > 1 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2"}`}>
          {/* Win/Draw/Loss donut */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Win Rate
            </h3>
            <div className="flex items-center gap-5">
              <DonutChart wins={aggregate.wins} draws={aggregate.draws} losses={aggregate.losses} size={88} />
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                  <span className="text-slate-600 dark:text-slate-300">{aggregate.wins} Wins</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" />
                  <span className="text-slate-600 dark:text-slate-300">{aggregate.draws} Draws</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  <span className="text-slate-600 dark:text-slate-300">{aggregate.losses} Losses</span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Form */}
          {combinedForm.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Recent Form
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {combinedForm.map((entry, i) => (
                  <FormBadge key={i} result={entry.result || entry} />
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[10px]">
                <span className="text-green-600 dark:text-green-400 font-medium">
                  {combinedForm.filter((e) => (e.result || e) === "W").length}W
                </span>
                <span className="text-yellow-600 dark:text-yellow-400 font-medium">
                  {combinedForm.filter((e) => (e.result || e) === "D").length}D
                </span>
                <span className="text-red-600 dark:text-red-400 font-medium">
                  {combinedForm.filter((e) => (e.result || e) === "L").length}L
                </span>
                <span className="text-slate-400 ml-1">last {combinedForm.length} matches</span>
              </div>
            </div>
          )}

          {/* Goals per team bar chart — only useful with multiple teams */}
          {myTeams.length > 1 && teamGoalBars.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Goals by Team
              </h3>
              <MiniBarChart
                data={teamGoalBars}
                colorFn={() => "bg-blue-500 dark:bg-blue-400"}
              />
            </div>
          )}
        </section>
      </>
      )}

      {/* My Teams */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
          <UsersRound size={15} className="text-slate-400" /> My Teams
          <span className="text-[11px] font-normal text-slate-400">{myTeams.length}</span>
        </h2>
        {myTeams.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 max-w-md mx-auto">
            <div className="flex flex-col items-center gap-2 py-12 px-6 text-center">
              <UsersRound size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No teams assigned yet</p>
              <p className="text-xs text-slate-400 dark:text-slate-500">Ask your organization admin to assign you to a team.</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {myTeams.map((team) => {
              const analytics = analyticsMap[team.id];
              const ov = analytics?.overview;
              return (
                <Link
                  key={team.id}
                  to={`/app/teams/${team.id}`}
                  className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-700"
                >
                  <div className="flex items-center gap-3 mb-3">
                    {team.logo_url ? (
                      <img src={team.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-600" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-100 dark:bg-teal-900/30">
                        <ShieldCheck size={20} className="text-teal-600 dark:text-teal-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">{team.name}</p>
                      {team.short_name && <p className="text-xs text-slate-400">{team.short_name}</p>}
                    </div>
                  </div>
                  {/* Mini stats row */}
                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-700/60 pt-3">
                    <span className="flex items-center gap-1" title="Players"><Users size={12} /> {team.player_count || 0} players</span>
                    <span className="flex items-center gap-1" title="Matches"><Film size={12} /> {team.match_count || 0} matches</span>
                    {ov && ov.played > 0 && (
                      <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium">
                        <span className="text-green-600 dark:text-green-400">{ov.wins}W</span>
                        <span className="text-slate-300 dark:text-slate-600">/</span>
                        <span className="text-red-600 dark:text-red-400">{ov.losses}L</span>
                      </span>
                    )}
                  </div>
                  {/* Form badges + manage link */}
                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      {analytics?.form?.length > 0
                        ? analytics.form.slice(-5).map((r, i) => <FormBadge key={i} result={r} />)
                        : <span className="text-[10px] text-slate-400 dark:text-slate-500">No recent form</span>
                      }
                    </div>
                    <span className="flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 group-hover:underline">
                      Manage <ArrowRight size={12} />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
      </>
      )}
    </div>
  );
}
