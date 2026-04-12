/**
 * PublicMatchDetail — Single published match view with scoreboard, timeline, stats, optional video.
 */
import { useState, useEffect, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft, Film, Clock, MapPin, Trophy,
  Target, Flag, Pause, ArrowLeftRight, CircleAlert, FileText, ShieldAlert,
  Sparkles, AlertTriangle,
} from "lucide-react";
import { getPublicMatch } from "../../api/publicApi";
import { PublicTeamLogo, PublicStatusBadge } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

/* ── Live Match Clock ─────────────────────────────────────────── */
const PERIOD_LABEL = { first_half: "1ST HALF", half_time: "HALF TIME", second_half: "2ND HALF", full_time: "FULL TIME" };

function LiveClock({ match }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);

  const period = match.live_period;
  const liveStartedAt = match.live_started_at;
  if (!period && !liveStartedAt) return null;

  let displayMin = null;
  let label = PERIOD_LABEL[period] || null;

  if (period === "first_half" && match.kickoff_1h_at) {
    const elapsed = Math.floor((now - new Date(match.kickoff_1h_at).getTime()) / 1000);
    displayMin = Math.min(Math.floor(elapsed / 60), 45);
  } else if (period === "half_time") {
    displayMin = 45;
  } else if (period === "second_half" && match.kickoff_2h_at) {
    const elapsed = Math.floor((now - new Date(match.kickoff_2h_at).getTime()) / 1000);
    displayMin = 45 + Math.min(Math.floor(elapsed / 60), 45);
  } else if (period === "full_time") {
    displayMin = 90;
  } else if (liveStartedAt) {
    const elapsed = Math.max(0, Math.floor((now - new Date(liveStartedAt).getTime()) / 1000));
    displayMin = Math.floor(elapsed / 60);
    label = "LIVE SESSION";
  }

  return (
    <div className="flex flex-col items-center gap-0.5">
      {displayMin != null && (
        <span className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">{displayMin}&apos;</span>
      )}
      {label && (
        <span className="text-[10px] font-bold uppercase tracking-wider text-red-500/80 dark:text-red-400/80">
          {label}
        </span>
      )}
    </div>
  );
}

/* ── AI Analysis Summary Banner ─────────────────────────────── */
function AIAnalysisBanner({ analysis, matchId, glass }) {
  const { orgSlug } = usePublicOrg();
  const modules = analysis.modules || [];
  const playersMod = modules.find((m) => m.key === "players");
  const ballMod = modules.find((m) => m.key === "ball_control");
  const foulMod = modules.find((m) => m.key === "foul_review");
  const summaryMod = modules.find((m) => m.key === "team_summary");

  const stats = [];
  if (playersMod) stats.push({ label: "Players Tracked", value: playersMod.players?.length || 0 });
  if (ballMod) stats.push({ label: "Possession", value: `${ballMod.team_1}% – ${ballMod.team_2}%` });
  if (summaryMod?.top_speed_player) {
    const tsp = summaryMod.top_speed_player;
    const tspLabel = tsp.name || (tsp.jersey_number ? `#${tsp.jersey_number}` : `#${tsp.id}`);
    stats.push({ label: "Top Speed", value: `${tsp.max_speed} km/h · ${tspLabel}` });
  }
  if (foulMod) stats.push({ label: "Fouls Detected", value: `${foulMod.confirmed_fouls}/${foulMod.total_candidates}` });

  return (
    <div className={`overflow-hidden ${glass}`}>
      <div className="px-5 py-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Left: Title + badge */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 dark:bg-violet-500/15">
              <Sparkles size={18} className="text-violet-500 dark:text-violet-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">AI Analysis</h3>
                <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                  Analyzed
                </span>
              </div>
              {analysis.completed_at && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {new Date(analysis.completed_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </p>
              )}
            </div>
          </div>

          {/* Right: CTA */}
          <Link
            to={`/${orgSlug}/matches/${matchId}/analysis`}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-violet-500 hover:shadow-lg active:bg-violet-700"
          >
            View Full Analysis
            <ArrowLeft size={13} className="rotate-180" />
          </Link>
        </div>

        {/* Headline stats row */}
        {stats.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg bg-slate-50/80 px-3 py-2 dark:bg-slate-800/50">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{s.label}</p>
                <p className="text-sm font-bold tabular-nums text-slate-700 dark:text-slate-200">{s.value}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Lucide-based event icons ─────────────────────────────────── */
const I = (Icon, cls) => <Icon size={14} className={cls} />;
const YELLOW_RECT = <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-yellow-400" />;
const RED_RECT    = <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-red-500" />;

const EVENT_ICON = {
  goal:                I(Target, "text-emerald-500"),
  yellow_card:         YELLOW_RECT,
  red_card:            RED_RECT,
  substitution:        I(ArrowLeftRight, "text-blue-500"),
  kick_off:            I(Flag, "text-sky-500"),
  kickoff_first_half:  I(Flag, "text-sky-500"),
  kickoff_second_half: I(Flag, "text-sky-500"),
  half_time:           I(Pause, "text-slate-400"),
  full_time:           I(Trophy, "text-amber-500"),
  foul_review:         I(ShieldAlert, "text-red-400"),
  note:                I(FileText, "text-slate-400"),
};

function formatOffset(sec) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  return `${m}'`;
}

function TeamBlock({ team, fallback, prefix = "" }) {
  const inner = (
    <>
      <PublicTeamLogo team={team} size={56} />
      <p className="text-center text-sm font-bold text-slate-800 dark:text-white sm:text-base">{team?.name || fallback}</p>
      {team?.short_name && <p className="text-xs text-slate-400 dark:text-slate-500">{team.short_name}</p>}
    </>
  );
  if (team?.id) {
    return <Link to={`${prefix}/teams/${team.id}`} className="flex flex-col items-center gap-2 transition hover:opacity-80">{inner}</Link>;
  }
  return <div className="flex flex-col items-center gap-2">{inner}</div>;
}

/* Glass card helper */
const GLASS = "rounded-2xl border border-slate-200/40 bg-white/50 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/50";
const GLASS_SM = "rounded-xl border border-slate-200/40 bg-white/45 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/45";

export default function PublicMatchDetail() {
  const { id } = useParams();
  const { orgSlug } = usePublicOrg();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [transitionNotice, setTransitionNotice] = useState(null);
  const prefix = orgSlug ? `/${orgSlug}` : "";

  const load = useCallback((showSpinner = true) => {
    if (!orgSlug) return;
    if (showSpinner) setLoading(true);
    getPublicMatch(orgSlug, id)
      .then((r) => {
        setMatch((prev) => {
          const next = r.data;
          if (prev) {
            if (prev.status !== "live" && (next.status === "live" || next.is_live)) {
              setTransitionNotice({
                tone: "red",
                text: "This fixture is now live.",
              });
            } else if (prev.status !== "processing" && next.status === "processing") {
              setTransitionNotice({
                tone: "amber",
                text: "Live coverage has ended. Results are being prepared.",
              });
            } else if (prev.status !== "completed" && next.status === "completed") {
              setTransitionNotice({
                tone: "emerald",
                text: "This match has finished. Final results are now available.",
              });
            }
          }
          return next;
        });
        setError(null);
      })
      .catch(() => setError("Match not found or not public."))
      .finally(() => setLoading(false));
  }, [orgSlug, id]);

  useEffect(() => { load(true); }, [load]);

  useEffect(() => {
    if (!transitionNotice) return;
    const timeout = setTimeout(() => setTransitionNotice(null), 5000);
    return () => clearTimeout(timeout);
  }, [transitionNotice]);

  /* Auto-refresh while the match may still move between fixture/live/result states */
  const shouldPoll = match && !match.workflow_state?.includes("cancelled") && ["draft", "scheduled", "uploaded", "live", "processing"].includes(match.status);
  useEffect(() => {
    if (!shouldPoll) return;
    const iv = setInterval(() => load(false), 10000);
    return () => clearInterval(iv);
  }, [shouldPoll, load]);

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;
  if (error) return <div className="py-20 text-center"><p className="text-slate-400">{error}</p><Link to={prefix || "/"} className="mt-4 inline-block text-blue-600 hover:underline dark:text-blue-400">← Home</Link></div>;

  const home = match.home_team || {};
  const away = match.away_team || {};
  const timeline = match.timeline || match.events || [];
  const stats = match.stats || {};
  const isCancelled = match.workflow_state === "cancelled";
  const isLive = !isCancelled && (match.status === "live" || match.is_live);
  const hasLiveClock = isLive && Boolean(match.live_period || match.live_started_at);
  const isOverdue = !isCancelled && !isLive &&
    match.scheduled_kickoff &&
    new Date(match.scheduled_kickoff) < new Date() &&
    ["scheduled", "draft"].includes(match.status);

  return (
    <div className="space-y-6">
      <Link to={prefix || "/"} className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors duration-200 hover:text-slate-700 dark:hover:text-white"><ArrowLeft size={16} /> Back</Link>

      {/* ── Scoreboard ── */}
      <div className={`overflow-hidden ${GLASS}`}>
        {transitionNotice && (
          <div className={`flex items-center justify-center gap-2 border-b px-5 py-2.5 ${
            transitionNotice.tone === "red"
              ? "border-red-200/30 bg-red-500/5 dark:border-red-900/20 dark:bg-red-500/10"
              : transitionNotice.tone === "amber"
              ? "border-amber-200/30 bg-amber-500/5 dark:border-amber-900/20 dark:bg-amber-500/10"
              : "border-emerald-200/30 bg-emerald-500/5 dark:border-emerald-900/20 dark:bg-emerald-500/10"
          }`}>
            <span className={`text-xs font-bold uppercase tracking-wider ${
              transitionNotice.tone === "red"
                ? "text-red-600 dark:text-red-400"
                : transitionNotice.tone === "amber"
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}>
              {transitionNotice.text}
            </span>
          </div>
        )}

        {/* Status bar */}
        <div className="flex items-center justify-between border-b border-slate-200/30 px-5 py-2.5 dark:border-slate-700/30">
          <div className="flex items-center gap-2.5">
            <PublicStatusBadge status={match.status} workflowState={match.workflow_state} />
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {match.source_type === "live" ? "Live Source" : "Uploaded"}
            </span>
          </div>
          {match.organization_name && <span className="text-xs text-slate-400 dark:text-slate-500">{match.organization_name}</span>}
        </div>

        {/* Cancelled banner */}
        {isCancelled && (
          <div className="flex items-center justify-center gap-2 border-b border-red-200/30 bg-red-500/5 py-3 dark:border-red-900/20 dark:bg-red-500/10">
            <span className="text-sm font-bold uppercase tracking-wider text-red-600 dark:text-red-400">This fixture has been cancelled</span>
          </div>
        )}

        {/* Overdue banner */}
        {isOverdue && (
          <div className="flex items-center justify-center gap-2 border-b border-orange-200/30 bg-orange-500/5 py-2.5 dark:border-orange-900/20 dark:bg-orange-500/10">
            <AlertTriangle size={14} className="text-orange-500 dark:text-orange-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">Kick-off time has passed — awaiting update</span>
          </div>
        )}

        {/* Live indicator */}
        {isLive && (
          <div className="flex items-center justify-center gap-2 border-b border-red-200/30 bg-red-500/5 py-1.5 dark:border-red-900/20 dark:bg-red-500/10">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400">Live</span>
          </div>
        )}

        {/* Teams + Score */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-6 py-8 sm:py-10">
          <TeamBlock team={home} fallback="Home" prefix={prefix} />
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-center gap-3 text-4xl font-extrabold tabular-nums sm:text-5xl">
              <span className="text-slate-900 dark:text-white">{match.goals_home ?? "-"}</span>
              <span className="text-slate-300 dark:text-slate-600">:</span>
              <span className="text-slate-900 dark:text-white">{match.goals_away ?? "-"}</span>
            </div>
            {hasLiveClock && <LiveClock match={match} />}
            {isLive && !hasLiveClock && (
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
                Waiting for kick-off
              </p>
            )}
            {!isLive && match.scheduled_kickoff && ["scheduled", "draft", "uploaded"].includes(match.status) && (
              <p className={`mt-1 flex items-center gap-1 text-xs ${isOverdue ? "text-orange-600 dark:text-orange-400" : "text-blue-600 dark:text-blue-400"}`}>
                <Clock size={12} />
                Scheduled {new Date(match.scheduled_kickoff).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
            {!isLive && match.kickoff_1h_at && ["completed", "archived"].includes(match.status) && (
              <p className="mt-1 flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                <Flag size={12} />
                Kicked off {new Date(match.kickoff_1h_at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>
          <TeamBlock team={away} fallback="Away" prefix={prefix} />
        </div>
      </div>

      {/* ── Summary Cards ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Goals", home: stats.goals?.home ?? match.goals_home, away: stats.goals?.away ?? match.goals_away, icon: <Target size={18} className="text-emerald-500" /> },
          { label: "Yellow Cards", home: stats.yellow_cards?.home ?? match.yellow_cards_home, away: stats.yellow_cards?.away ?? match.yellow_cards_away, icon: <span className="inline-block h-5 w-3.5 rounded-[2px] bg-yellow-400 shadow-sm" /> },
          { label: "Red Cards", home: stats.red_cards?.home ?? match.red_cards_home, away: stats.red_cards?.away ?? match.red_cards_away, icon: <span className="inline-block h-5 w-3.5 rounded-[2px] bg-red-500 shadow-sm" /> },
          { label: "Substitutions", home: stats.substitutions?.home ?? match.substitutions_home, away: stats.substitutions?.away ?? match.substitutions_away, icon: <ArrowLeftRight size={18} className="text-blue-500" /> },
        ].map((s) => (
          <div key={s.label} className="group rounded-xl border border-slate-200/30 bg-white/60 p-4 text-center shadow-sm backdrop-blur-lg transition-all duration-200 hover:-translate-y-[1px] hover:shadow-lg dark:border-slate-600/30 dark:bg-slate-800/60">
            <div className="flex justify-center transition-transform duration-200 group-hover:scale-110">{s.icon}</div>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">{s.label}</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-slate-800 dark:text-white">{s.home ?? 0} - {s.away ?? 0}</p>
          </div>
        ))}
      </div>

      {/* ── Published Video ── */}
      {match.video_url && (
        <div className={`overflow-hidden ${GLASS}`}>
          <div className="flex items-center gap-2 border-b border-slate-200/30 px-4 py-2.5 dark:border-slate-700/30">
            <Film size={14} className="text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-white">Match Video</h3>
          </div>
          <video src={match.video_url} controls className="w-full" />
        </div>
      )}

      {/* ── Event Timeline ── */}
      {timeline.length > 0 && (
        <div className={GLASS}>
          <div className="border-b border-slate-200/30 px-4 py-3 dark:border-slate-700/30">
            <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-white">Match Timeline</h3>
          </div>
          <div className="divide-y divide-slate-100/50 dark:divide-slate-800/30">
            {timeline.map((ev) => (
              <div key={ev.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-10 shrink-0 text-right text-xs font-medium text-slate-400 dark:text-slate-500">{ev.minute || formatOffset(ev.offset_seconds)}</span>
                <span className="text-base">{EVENT_ICON[ev.event_type] || <FileText size={16} className="text-slate-400" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-700 dark:text-white">
                    {ev.label || ev.primary_player_name || ev.event_type.replace(/_/g, " ")}
                    {!ev.label && ev.secondary_player_name && <span className="text-slate-400"> → {ev.secondary_player_name}</span>}
                  </p>
                  {ev.team_name && <p className="text-xs text-slate-400 dark:text-slate-500">{ev.team_name}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Match Details ── */}
      {(match.competition || match.stage || match.venue || match.description) && (
        <div className={GLASS}>
          <div className="border-b border-slate-200/30 px-4 py-3 dark:border-slate-700/30">
            <h3 className="text-sm font-semibold tracking-tight text-slate-800 dark:text-white">Match Details</h3>
          </div>
          <div className="grid gap-3 px-4 py-4 sm:grid-cols-2">
            {match.competition && (
              <div className="flex items-start gap-2.5">
                <Trophy size={14} className="mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Competition</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{match.competition}{match.stage ? ` · ${match.stage}` : ""}</p>
                </div>
              </div>
            )}
            {!match.competition && match.stage && (
              <div className="flex items-start gap-2.5">
                <Trophy size={14} className="mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Stage</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{match.stage}</p>
                </div>
              </div>
            )}
            {match.venue && (
              <div className="flex items-start gap-2.5">
                <MapPin size={14} className="mt-0.5 shrink-0 text-blue-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Venue</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{match.venue}</p>
                </div>
              </div>
            )}
            {match.scheduled_kickoff && (
              <div className="flex items-start gap-2.5">
                <Clock size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Kick-off</p>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{new Date(match.scheduled_kickoff).toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </div>
            )}
            {match.description && (
              <div className="sm:col-span-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">Description</p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{match.description}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── AI Analysis Section ── */}
      {match.ai_analysis && match.ai_analysis.modules?.length > 0 && (
        <AIAnalysisBanner analysis={match.ai_analysis} matchId={id} glass={GLASS} />
      )}

      {/* ── Match info footer ── */}
      <div className="rounded-xl border border-slate-200/30 bg-white/60 px-4 py-3 text-xs font-medium text-slate-600 shadow-sm backdrop-blur-lg dark:border-slate-600/30 dark:bg-slate-800/60 dark:text-slate-300">
        <p>{match.organization_name}{match.created_at ? ` · ${new Date(match.created_at).toLocaleDateString()}` : ""}</p>
      </div>
    </div>
  );
}
