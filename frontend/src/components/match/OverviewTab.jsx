import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Play,
  Loader2,
  CheckCircle,
  XCircle,
  Ban,
  Clock,
  Shield,
  Crosshair,
  AlertTriangle,
  ArrowRight,
  Info,
  Lock,
  Radio,
  Eye,
  Flag,
  Video,
  MapPin,
} from "lucide-react";
import { SummaryCards, BallControlBar, TeamComparison } from "../analytics";
import { SectionCard } from "../ui";
import { getCalibration, getMatchFoulReviews } from "../../api/analysis";
import { attachUpload } from "../../api/matches";
import useAuth from "../../hooks/useAuth";

export default function OverviewTab({
  match,
  job,
  analytics,
  teamNames,
  onStart,
  onCancel,
  polling,
  onNavigateTab,
  onMatchReload,
  readOnly = false,
}) {
  const navigate = useNavigate();
  const a = analytics;
  const isLive = match.source_type === "live";
  const liveCtx = match.live_context;

  // Fetch calibration data independently so it works pre-analysis
  const [calData, setCalData] = useState(null);
  const [foulJob, setFoulJob] = useState(null);

  useEffect(() => {
    if (!match?.id) return;
    getCalibration(match.id)
      .then(({ data }) => {
        const hasPoints = data.image_points && data.image_points.length > 0;
        setCalData(hasPoints ? data : null);
      })
      .catch(() => setCalData(null));
    getMatchFoulReviews(match.id)
      .then(({ data }) => {
        const list = data.results || data;
        if (list.length > 0) setFoulJob(list[0]);
      })
      .catch(() => {});
  }, [match?.id, analytics]);

  return (
    <>
      {/* Match info card */}
      <SectionCard>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-800 dark:text-white">
              {match.title}
            </h2>
            {match.description && (
              <p className="text-sm text-slate-500 dark:text-slate-400">{match.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <Clock size={12} />
                {isLive ? "Live session" : "Uploaded"}{" "}
                {new Date(match.created_at).toLocaleString()}
              </span>
              <span>by {match.uploaded_by_username}</span>
            </div>
            {/* Team names display */}
            <div className="flex items-center gap-4 pt-1">
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-blue-500" />
                {teamNames.team_1}
              </span>
              <span className="text-xs text-slate-400">vs</span>
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
                {teamNames.team_2}
              </span>
            </div>
            {/* Match details */}
            {(match.competition || match.stage || match.venue || match.scheduled_kickoff || match.notes) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-400 dark:text-slate-500">
                {match.competition && <span className="flex items-center gap-1"><Shield size={11} /> {match.competition}{match.stage ? ` · ${match.stage}` : ""}</span>}
                {!match.competition && match.stage && <span className="flex items-center gap-1"><Flag size={11} /> {match.stage}</span>}
                {match.venue && <span className="flex items-center gap-1"><MapPin size={11} className="shrink-0" /> {match.venue}</span>}
                {match.scheduled_kickoff && <span className="flex items-center gap-1"><Clock size={11} /> {new Date(match.scheduled_kickoff).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}
                {match.notes && <span className="flex items-center gap-1"><Info size={11} /> {match.notes}</span>}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {a && (
              <>
                <QuickBadge
                  label={a.calibration_status === "calibrated" ? "Calibrated" : "Not calibrated"}
                  color={a.calibration_status === "calibrated" ? "green" : "slate"}
                />
                {a.has_movement_data && <QuickBadge label="Movement data" color="blue" />}
                {a.trajectories && <QuickBadge label="Trajectories" color="indigo" />}
              </>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Video upload zone — shown when match has no video and is draft/scheduled */}
      {!readOnly && !match.video && !isLive && ["draft", "scheduled"].includes(match.status) && (
        <VideoUploadZone matchId={match.id} onUploaded={onMatchReload} />
      )}

      {/* Live match overview */}
      {isLive && <LiveMatchOverview match={match} liveCtx={liveCtx} onNavigateTab={onNavigateTab} navigate={navigate} readOnly={readOnly} />}

      {/* Analysis controls */}
      {!readOnly && <AnalysisPanel job={job} onStart={onStart} onCancel={onCancel} polling={polling} />}

      {/* Calibration notice */}
      {!readOnly && <CalibrationStatusCard analytics={a} calData={calData} matchId={match.id} onNavigateTab={onNavigateTab} />}

      {/* Workflow readiness card — only before analysis completes */}
      {(!job || job.status !== "completed") && (
        <WorkflowReadinessCard job={job} />
      )}

      {/* Analytics content */}
      {a && (
        <>
          {a.summary && <SummaryCards summary={a.summary} />}

          <div className="grid gap-4 lg:grid-cols-2">
            {a.ball_control && (
              <SectionCard title="Ball Control" subtitle="Estimated possession based on ball proximity">
                <BallControlBar ballControl={a.ball_control} teamNames={teamNames} />
              </SectionCard>
            )}
            {a.team_comparison && (
              <SectionCard title="Team Comparison" subtitle="Key metrics by team">
                <TeamComparison
                  teamComparison={a.team_comparison}
                  hasMovementData={a.has_movement_data}
                  teamNames={teamNames}
                />
              </SectionCard>
            )}
          </div>

          {/* Quick quality summary */}
          <QualitySummary analytics={a} />
        </>
      )}

      {/* Foul review summary */}
      <FoulReviewSummary foulJob={foulJob} onNavigateTab={onNavigateTab} />
    </>
  );
}

function QuickBadge({ label, color }) {
  const colors = {
    green: "bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800/50",
    blue: "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/50",
    indigo: "bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/50",
    amber: "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50",
    slate: "bg-slate-50 dark:bg-slate-700/50 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-600/50",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${colors[color] || colors.slate}`}>
      {label}
    </span>
  );
}

/* ── Live Match Overview (rich summary for live-source matches) ── */

function LiveMatchOverview({ match, liveCtx, onNavigateTab, navigate, readOnly }) {
  const imported = !!match.imported_from_live_at;
  const isRunning = match.status === "live";
  const sessionId = liveCtx?.session_id;

  return (
    <div className="space-y-4">
      {/* Source badge + status banner */}
      <div className={`rounded-xl border px-5 py-4 ${
        isRunning
          ? "border-rose-200 bg-rose-50 dark:border-rose-800/50 dark:bg-rose-900/20"
          : "border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-900/20"
      }`}>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className={`rounded-lg p-2 ${
              isRunning ? "bg-rose-100 dark:bg-rose-900/40" : "bg-emerald-100 dark:bg-emerald-900/40"
            }`}>
              <Radio size={16} className={
                isRunning ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
              } />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                  <Radio size={10} /> Live Source
                </span>
                <span className={`text-sm font-semibold ${
                  isRunning ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"
                }`}>
                  {isRunning ? "Live Session Running" : "Live Data Imported"}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {liveCtx?.total_incidents ?? 0} incident{liveCtx?.total_incidents !== 1 ? "s" : ""}
                {liveCtx?.total_events > 0 && ` · ${liveCtx.total_events} events`}
                {liveCtx?.started_at && ` · Started ${new Date(liveCtx.started_at).toLocaleString()}`}
                {match.imported_from_live_at && ` · Imported ${new Date(match.imported_from_live_at).toLocaleString()}`}
              </p>
            </div>
          </div>
          {!readOnly && (
            <div className="flex items-center gap-2 flex-wrap">
              {sessionId && (
                <button
                  onClick={() => navigate(`/app/live-mode/session/${sessionId}`)}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition ${
                    isRunning ? "bg-rose-600 hover:bg-rose-700" : "bg-slate-600 hover:bg-slate-700"
                  }`}
                >
                  <Eye size={13} />
                  {isRunning ? "Open Session" : "Post-Live Review"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Imported live video — hidden; raw live recordings are not useful for playback */}

      {/* Summary stat cards */}
      {imported && <LiveSummaryCards match={match} />}

      {/* Foul review summary */}
      {imported && (match.foul_reviewed_count > 0 || match.no_foul_count > 0 || match.pending_incident_count > 0) && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 shadow-sm dark:shadow-black/20 p-4 transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
          <div className="flex items-center gap-2 mb-3">
            <Shield size={16} className="text-amber-500" />
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Foul Review Summary</h3>
            {onNavigateTab && !readOnly && (
              <button onClick={() => onNavigateTab("fouls")} className="ml-auto text-xs font-medium text-amber-600 hover:text-amber-700 flex items-center gap-1">
                View details <ArrowRight size={12} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <MiniStat label="Fouls" value={match.foul_reviewed_count} color="text-red-600" />
            <MiniStat label="No Foul" value={match.no_foul_count} color="text-emerald-600" />
            <MiniStat label="Pending" value={match.pending_incident_count} color="text-amber-600" />
          </div>
        </div>
      )}

      {/* Quick links */}
      {!readOnly && !isRunning && sessionId && (
        <div className="flex flex-wrap gap-2">
          <QuickLink icon={Eye} label="Post-Live Review" onClick={() => navigate(`/app/live-mode/session/${sessionId}`)} />
          <QuickLink icon={Flag} label="Foul Review" onClick={() => onNavigateTab?.("fouls")} />
        </div>
      )}
    </div>
  );
}

function LiveSummaryCards({ match }) {
  const cards = [
    { icon: "⚽", label: "Goals", home: match.goals_home, away: match.goals_away },
    { icon: "🟨", label: "Yellow Cards", home: match.yellow_cards_home, away: match.yellow_cards_away },
    { icon: "🟥", label: "Red Cards", home: match.red_cards_home, away: match.red_cards_away },
    { icon: "🔄", label: "Substitutions", home: match.substitutions_home, away: match.substitutions_away },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((c) => (
        <div key={c.label} className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 p-4 text-center shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 dark:shadow-black/20">
          <span className="text-lg">{c.icon}</span>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{c.label}</p>
          <p className="text-lg font-black text-slate-800 dark:text-white tabular-nums mt-0.5">
            {c.home} <span className="text-slate-400 text-sm">:</span> {c.away}
          </p>
        </div>
      ))}
    </div>
  );
}

function MiniStat({ label, value, color }) {
  return (
    <div className="text-center">
      <p className={`text-xl font-black tabular-nums ${color}`}>{value}</p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
}

function QuickLink({ icon: Icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
    >
      <Icon size={13} />
      {label}
    </button>
  );
}

/* ── Calibration / Analytics Readiness Card ── */

const CAL_STATES = {
  calibrated: {
    border: "border-green-200 dark:border-green-800/50",
    bg: "bg-green-50 dark:bg-green-900/20",
    icon: CheckCircle,
    iconClass: "text-green-600 dark:text-green-400",
    title: "Pitch Calibration Active",
  },
  weak: {
    border: "border-amber-200 dark:border-amber-800/50",
    bg: "bg-amber-50 dark:bg-amber-900/20",
    icon: AlertTriangle,
    iconClass: "text-amber-600 dark:text-amber-400",
    title: "Weak Calibration",
  },
  invalid: {
    border: "border-red-200 dark:border-red-800/50",
    bg: "bg-red-50 dark:bg-red-900/20",
    icon: XCircle,
    iconClass: "text-red-600 dark:text-red-400",
    title: "Invalid Calibration",
  },
  not_calibrated: {
    border: "border-slate-200 dark:border-slate-600/60",
    bg: "bg-white dark:bg-slate-800",
    icon: Crosshair,
    iconClass: "text-slate-400",
    title: "Pitch Not Calibrated",
  },
};

function CalibrationStatusCard({ analytics, calData, matchId, onNavigateTab }) {
  const a = analytics || {};

  // Determine calibration status from analytics (post-analysis) or calData (pre-analysis)
  let statusKey = "not_calibrated";
  let pointCount = 0;
  let avgError = null;
  let qualityLabel = null;

  if (a.calibration_status) {
    // Post-analysis: use analytics data
    const isCalibrated = a.calibration_status === "calibrated";
    const isInvalid = a.calibration_status === "invalid";
    const isWeak = a.calibration_quality === "weak";
    statusKey = isInvalid ? "invalid" : isWeak ? "weak" : isCalibrated ? "calibrated" : "not_calibrated";
    pointCount = a.calibration_point_count || 0;
    avgError = a.calibration_avg_error;
    qualityLabel = a.calibration_quality;
  } else if (calData) {
    // Pre-analysis: use directly-fetched calibration data
    const q = calData.quality;
    statusKey = q === "invalid" ? "invalid" : q === "weak" ? "weak" : (q === "excellent" || q === "good") ? "calibrated" : "not_calibrated";
    pointCount = calData.image_points?.length || 0;
    avgError = calData.avg_error;
    qualityLabel = q || null;
  }

  const state = CAL_STATES[statusKey];
  const Icon = state.icon;
  const isCalibrated = statusKey === "calibrated";
  const isWeak = statusKey === "weak";
  const isInvalid = statusKey === "invalid";

  // Metric availability
  const hasMovement = a.has_movement_data;
  const hasTrajectories = !!a.trajectories;

  return (
    <div className={`rounded-xl border p-4 ${state.border} ${state.bg}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <Icon size={18} className={`mt-0.5 shrink-0 ${state.iconClass}`} />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{state.title}</h3>

            {/* Copy per state */}
            {!isCalibrated && !isInvalid && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Pitch calibration is recommended before analysis for accurate speed, distance, and
                top-down tactical analytics. Calibrate this match to unlock full movement metrics.
              </p>
            )}
            {isCalibrated && !isWeak && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Movement and tactical analytics are available with this calibration.
              </p>
            )}
            {isWeak && (
              <p className="mt-1 text-xs text-amber-700">
                Calibration quality is weak — speed and distance data may be inaccurate. Recalibration recommended for better movement accuracy.
              </p>
            )}
            {isInvalid && (
              <p className="mt-1 text-xs text-red-600">
                Calibration is invalid. Speed, distance, and tactical analytics are unavailable. Please recalibrate.
              </p>
            )}

            {/* Quality details when calibrated */}
            {isCalibrated && (
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                {qualityLabel && (
                  <span className="text-slate-600 dark:text-slate-400">
                    Quality: <span className="font-semibold capitalize">{qualityLabel}</span>
                  </span>
                )}
                {pointCount > 0 && (
                  <span className="text-slate-600 dark:text-slate-400">
                    Points: <span className="font-semibold">{pointCount}</span>
                  </span>
                )}
                {avgError != null && (
                  <span className="text-slate-600 dark:text-slate-400">
                    Avg error: <span className="font-semibold">{avgError.toFixed(1)} m</span>
                  </span>
                )}
              </div>
            )}

            {/* Metric availability row */}
            <div className="mt-2.5 flex flex-wrap gap-2">
              <MetricPill ok={hasMovement} label="Speed & Distance" />
              <MetricPill ok={hasTrajectories} label="Trajectories" />
              <MetricPill ok={isCalibrated} label="Tactical top-down" />
            </div>
          </div>
        </div>

        {/* CTA */}
        {(!isCalibrated || isWeak || isInvalid) && onNavigateTab && (
          <button
            onClick={() => onNavigateTab("calibration")}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
          >
            <Crosshair size={13} />
            {isCalibrated ? "Recalibrate" : "Calibrate Pitch"}
            <ArrowRight size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

function MetricPill({ ok, label }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
        ok
          ? "bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300"
          : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
      }`}
    >
      {ok ? <CheckCircle size={10} /> : <XCircle size={10} />}
      {label}
    </span>
  );
}

/* ── Workflow Readiness Card (pre-analysis) ── */

function WorkflowReadinessCard({ job }) {
  const isRunning = job && ["pending", "running"].includes(job.status);
  const isFailed = job?.status === "failed";

  const items = [
    {
      label: "Analysis",
      value: isRunning ? "In progress…" : isFailed ? "Failed" : "Not started",
      status: isRunning ? "running" : isFailed ? "failed" : "locked",
      help: "Run analysis to detect players, teams, and ball tracking.",
    },
    {
      label: "Video review",
      value: "Locked",
      status: "locked",
      help: "Available after analysis completes.",
    },
    {
      label: "Player tracking",
      value: "Locked",
      status: "locked",
      help: "Available after analysis completes.",
    },
    {
      label: "Tactical analytics",
      value: "Locked",
      status: "locked",
      help: "Requires completed analysis and pitch calibration.",
    },
  ];

  const dotColor = {
    running: "bg-blue-500 animate-pulse",
    failed: "bg-red-500",
    locked: "bg-slate-300",
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 shadow-sm dark:shadow-black/20 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Info size={16} className="text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Workflow Status</h3>
      </div>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
        Run analysis to unlock video review, player tracking, and tactical analytics.
        Pitch calibration is available now and recommended before analysis for accurate movement metrics.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(({ label, value, status: s, help }) => (
          <div key={label} className="flex items-start gap-1.5" title={help}>
            <span className={`mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${dotColor[s]}`} />
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
              <div className="flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {s === "locked" && <Lock size={9} className="text-slate-400" />}
                {value}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function QualitySummary({ analytics }) {
  const a = analytics;
  const isCalibrated = a.calibration_status === "calibrated";
  const items = [
    { label: "Tracking", value: a.summary?.total_players > 0 ? `${a.summary.total_players} players` : "None", ok: a.summary?.total_players > 0 },
    { label: "Teams", value: `${[a.summary?.team_1_count > 0, a.summary?.team_2_count > 0].filter(Boolean).length} detected`, ok: a.summary?.team_1_count > 0 },
    { label: "Calibration", value: isCalibrated ? (a.calibration_quality || "active") : "Not set", ok: isCalibrated },
    { label: "Movement", value: a.has_movement_data ? "Available" : "Unavailable", ok: a.has_movement_data },
  ];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 shadow-sm dark:shadow-black/20 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Shield size={16} className="text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Analysis Quality</h3>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(({ label, value, ok }) => (
          <div key={label} className="flex items-start gap-1.5">
            <span className={`mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${ok ? "bg-green-500" : "bg-slate-300 dark:bg-slate-600"}`} />
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">{value}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AnalysisPanel({ job, onStart, onCancel, polling }) {
  const [showRerunModal, setShowRerunModal] = useState(false);

  if (!job) {
    return (
      <div className="app-section-card p-5 text-center">
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">No analysis has been run yet.</p>
        <button onClick={onStart} className="btn-primary">
          <Play size={16} />
          Start Analysis
        </button>
      </div>
    );
  }

  if (job.status === "pending" || job.status === "running") {
    return (
      <div className="app-section-card p-5">
        <div className="flex items-center gap-3 mb-3">
          <Loader2 size={20} className="animate-spin text-blue-600" />
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {job.step_message || "Starting analysis…"}
          </span>
        </div>
        <div className="mb-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div
            className="h-full rounded-full bg-blue-600 transition-all duration-500"
            style={{ width: `${job.progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400">{job.progress}% complete</span>
          <button
            onClick={onCancel}
            className="btn-secondary border-red-200 dark:border-red-800 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
          >
            <Ban size={14} />
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (job.status === "completed") {
    return (
      <>
        <div className="flex items-center gap-3 rounded-xl border border-green-200 dark:border-green-800/50 bg-green-50 dark:bg-green-900/20 p-4">
          <CheckCircle size={18} className="text-green-600 dark:text-green-400" />
          <span className="text-sm font-medium text-green-700 dark:text-green-300">Analysis complete</span>
          {job.completed_at && (
            <span className="ml-auto flex items-center gap-3">
              <span className="text-xs text-green-600 dark:text-green-400">
                {new Date(job.completed_at).toLocaleString()}
              </span>
              <button
                onClick={() => setShowRerunModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 dark:border-green-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-900/30 transition"
              >
                <Play size={12} />
                Re-run Analysis
              </button>
            </span>
          )}
          {!job.completed_at && (
            <button
              onClick={() => setShowRerunModal(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-green-300 dark:border-green-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-900/30 transition"
            >
              <Play size={12} />
              Re-run Analysis
            </button>
          )}
        </div>

        {showRerunModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-800 p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Re-run analysis?</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                This will start a new analysis run on the full match video.
                Previous results will be replaced once the new run completes.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  onClick={() => setShowRerunModal(false)}
                  className="rounded-lg border border-slate-200 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={() => { setShowRerunModal(false); onStart(); }}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition"
                >
                  Re-run Analysis
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  if (job.status === "failed") {
    return (
      <div className="app-section-card bg-red-50 dark:bg-red-900/20 p-5">
        <div className="flex items-center gap-3 mb-2">
          <XCircle size={20} className="text-red-600 dark:text-red-400" />
          <span className="text-sm font-medium text-red-700 dark:text-red-300">Analysis failed</span>
        </div>
        {job.error_message && (
          <p className="mb-3 text-xs text-red-500 dark:text-red-400">{job.error_message}</p>
        )}
        <button onClick={onStart} className="btn-primary">
          <Play size={16} />
          Retry Analysis
        </button>
      </div>
    );
  }

  // Cancelled
  return (
      <div className="app-section-card bg-slate-50 dark:bg-slate-700/40 p-5">
        <div className="flex items-center gap-3 mb-2">
          <Ban size={20} className="text-gray-500 dark:text-gray-400" />
          <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Analysis was cancelled</span>
      </div>
      <button onClick={onStart} className="btn-primary">
        <Play size={16} />
        Restart Analysis
      </button>
    </div>
  );
}

/* ── Foul Review Summary (small card on Overview) ── */
function FoulReviewSummary({ foulJob, onNavigateTab }) {
  if (!foulJob) return null;

  const isRunning = ["pending", "running"].includes(foulJob.status);
  const isCompleted = foulJob.status === "completed";
  const isFailed = foulJob.status === "failed";
  const isCancelled = foulJob.status === "cancelled";

  return (
    <div
      className={`rounded-xl border p-4 shadow-sm transition hover:shadow-md ${
        isCompleted
          ? "border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-900/20 hover:border-amber-300 dark:hover:border-amber-700"
          : isRunning
          ? "border-blue-200 dark:border-blue-800/50 bg-blue-50/50 dark:bg-blue-900/20 hover:border-blue-300 dark:hover:border-blue-700"
          : isFailed
          ? "border-red-200 dark:border-red-800/50 bg-red-50/50 dark:bg-red-900/20"
          : isCancelled
          ? "border-slate-200 dark:border-slate-600/60 bg-slate-50/50 dark:bg-slate-800"
          : "border-slate-200 dark:border-slate-600/60 dark:bg-slate-800"
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-amber-500" />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Foul Review</h3>
          {isRunning && <Loader2 size={14} className="animate-spin text-blue-500" />}
          {isCompleted && <CheckCircle size={14} className="text-green-500" />}
          {isFailed && <XCircle size={14} className="text-red-500" />}
          {isCancelled && <Ban size={14} className="text-slate-400" />}
        </div>
        <button
          onClick={() => onNavigateTab("fouls")}
          className="text-xs font-medium text-amber-600 hover:text-amber-700 flex items-center gap-1"
        >
          View details <ArrowRight size={12} />
        </button>
      </div>
      {isCompleted && (
        <p className="mt-1.5 text-xs text-slate-600">
          {foulJob.candidates_count} candidates analysed · {foulJob.fouls_count} potential foul{foulJob.fouls_count !== 1 ? "s" : ""} identified
        </p>
      )}
      {isRunning && (
        <p className="mt-1.5 text-xs text-slate-500">
          Review in progress… {foulJob.progress}%
        </p>
      )}
      {isFailed && (
        <p className="mt-1.5 text-xs text-red-600">Review failed</p>
      )}
      {isCancelled && (
        <p className="mt-1.5 text-xs text-slate-500">Review cancelled</p>
      )}
    </div>
  );
}

/* ── Official Match Record helpers (light-mode, for OverviewTab) ── */

function MatchRecordScoreboard({ scoreboard }) {
  const {
    home_team_name, away_team_name,
    home_score, away_score,
    home_yc, away_yc,
    home_rc, away_rc,
    home_subs, away_subs,
  } = scoreboard;

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
      {/* Score */}
      <div className="flex items-center gap-3">
        <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
          {home_team_name}
        </span>
        <span className="text-xl font-black tabular-nums text-slate-800 dark:text-white">
          {home_score}–{away_score}
        </span>
        <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
          {away_team_name}
        </span>
      </div>

      {/* Per-team stat pills */}
      <div className="flex items-center gap-3 text-xs">
        <StatPair label="YC" home={home_yc} away={away_yc} color="text-yellow-600" />
        <StatPair label="RC" home={home_rc} away={away_rc} color="text-red-600" />
        <StatPair label="SUB" home={home_subs} away={away_subs} color="text-blue-600" />
      </div>
    </div>
  );
}

function StatPair({ label, home, away, color }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`font-bold ${color}`}>{label}</span>
      <span className="tabular-nums text-slate-600 dark:text-slate-300">{home}–{away}</span>
    </span>
  );
}

function MatchRecordEventList({ events, homeTeamName, awayTeamName }) {
  const active = [...events]
    .filter((e) => e.status === "active")
    .sort((a, b) => {
      const am = getSortMinute(a);
      const bm = getSortMinute(b);
      return am !== bm ? am - bm : new Date(a.created_at) - new Date(b.created_at);
    });

  return (
    <div className="space-y-0.5">
      {active.map((ev) => {
        const cfg = getEventConfig(ev.event_type);
        const chip = getTeamChipData(ev.team_side, homeTeamName, awayTeamName);
        const minuteStr = formatEventMinute(ev);
        const isPhase = cfg.isPhase;

        return (
          <div
            key={ev.id}
            className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-700/30"
          >
            {/* Minute */}
            <span className={`w-8 shrink-0 text-right font-bold tabular-nums ${
              isPhase ? "text-slate-500 dark:text-slate-400" : "text-slate-600 dark:text-slate-300"
            }`}>
              {minuteStr}
            </span>

            {/* Label */}
            <span className={`font-semibold ${
              isPhase ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200"
            }`}>
              {cfg.label}
            </span>

            {/* Team chip */}
            {chip && (
              <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                {chip.name}
              </span>
            )}

            {/* Player info */}
            {ev.event_type === "substitution" ? (
              <span className="min-w-0 truncate text-slate-400">
                {ev.player_name && <span>{ev.player_name} on</span>}
                {ev.player_name && ev.secondary_player_name && " / "}
                {ev.secondary_player_name && <span>{ev.secondary_player_name} off</span>}
              </span>
            ) : ev.event_type === "score_correction" ? (
              <span className="text-slate-400">
                {ev.meta?.home_score ?? "?"}–{ev.meta?.away_score ?? "?"}
              </span>
            ) : ev.player_name ? (
              <span className="min-w-0 truncate text-slate-400">{ev.player_name}</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* ── Video Upload Zone ───────────────────────────────────────────────── */

function VideoUploadZone({ matchId, onUploaded }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef(null);

  const ACCEPTED = ".mp4,.mov,.avi,.mkv,.webm";

  const handleFile = (f) => {
    setError(null);
    if (f && f.size > 5 * 1024 * 1024 * 1024) {
      setError("File too large (max 5 GB).");
      return;
    }
    setFile(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setProgress(0);
    try {
      const formData = new FormData();
      formData.append("video", file);
      await attachUpload(matchId, formData);
      setFile(null);
      onUploaded?.();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(detail || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700/50">
        <div className="flex items-center gap-2">
          <Video size={16} className="text-blue-500" />
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Upload Match Video</h3>
        </div>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          Upload a video file to start analysis on this fixture.
        </p>
      </div>

      <div className="p-5">
        {!file ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onDrop={handleDrop}
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
            className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed py-12 px-6 cursor-pointer transition ${
              dragActive
                ? "border-blue-400 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-500"
                : "border-slate-200 dark:border-slate-600 hover:border-blue-300 hover:bg-slate-50 dark:hover:bg-slate-700/30 dark:hover:border-blue-700"
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-900/30">
              <Video size={24} className="text-blue-500" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Drop video file here or <span className="text-blue-600 dark:text-blue-400">browse</span>
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                MP4, MOV, AVI, MKV, WebM — up to 5 GB
              </p>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED}
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700/40 px-4 py-3">
              <Video size={20} className="shrink-0 text-blue-500" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">{file.name}</p>
                <p className="text-xs text-slate-400">{(file.size / (1024 * 1024)).toFixed(1)} MB</p>
              </div>
              {!uploading && (
                <button
                  onClick={() => setFile(null)}
                  className="text-slate-400 hover:text-red-500 transition"
                >
                  <XCircle size={18} />
                </button>
              )}
            </div>

            {uploading && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="h-full rounded-full bg-blue-600 animate-pulse" style={{ width: "100%" }} />
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={uploading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <><Loader2 size={16} className="animate-spin" /> Uploading…</>
              ) : (
                <><Play size={16} /> Upload & Continue</>
              )}
            </button>
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            <AlertTriangle size={14} /> {error}
          </div>
        )}
      </div>
    </div>
  );
}
