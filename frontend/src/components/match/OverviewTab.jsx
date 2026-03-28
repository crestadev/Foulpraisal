import { useState, useEffect } from "react";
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
} from "lucide-react";
import { SummaryCards, BallControlBar, TeamComparison } from "../analytics";
import { SectionCard } from "../ui";
import { getCalibration, getMatchFoulReviews } from "../../api/analysis";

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
}) {
  const a = analytics;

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
            <h2 className="text-xl font-bold tracking-tight text-slate-800">
              {match.title}
            </h2>
            {match.description && (
              <p className="text-sm text-slate-500">{match.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <Clock size={12} />
                Uploaded{" "}
                {new Date(match.created_at).toLocaleString()}
              </span>
              <span>by {match.uploaded_by_username}</span>
            </div>
            {/* Team names display */}
            <div className="flex items-center gap-4 pt-1">
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-blue-500" />
                {teamNames.team_1}
              </span>
              <span className="text-xs text-slate-400">vs</span>
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
                {teamNames.team_2}
              </span>
            </div>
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

      {/* Analysis controls */}
      <AnalysisPanel job={job} onStart={onStart} onCancel={onCancel} polling={polling} />

      {/* Calibration notice */}
      <CalibrationStatusCard analytics={a} calData={calData} matchId={match.id} onNavigateTab={onNavigateTab} />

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
    green: "bg-green-50 text-green-700 border-green-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    slate: "bg-slate-50 text-slate-500 border-slate-200",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${colors[color] || colors.slate}`}>
      {label}
    </span>
  );
}

/* ── Calibration / Analytics Readiness Card ── */

const CAL_STATES = {
  calibrated: {
    border: "border-green-200",
    bg: "bg-green-50",
    icon: CheckCircle,
    iconClass: "text-green-600",
    title: "Pitch Calibration Active",
  },
  weak: {
    border: "border-amber-200",
    bg: "bg-amber-50",
    icon: AlertTriangle,
    iconClass: "text-amber-600",
    title: "Weak Calibration",
  },
  invalid: {
    border: "border-red-200",
    bg: "bg-red-50",
    icon: XCircle,
    iconClass: "text-red-600",
    title: "Invalid Calibration",
  },
  not_calibrated: {
    border: "border-slate-200",
    bg: "bg-white",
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
            <h3 className="text-sm font-semibold text-slate-800">{state.title}</h3>

            {/* Copy per state */}
            {!isCalibrated && !isInvalid && (
              <p className="mt-1 text-xs text-slate-500">
                Pitch calibration is recommended before analysis for accurate speed, distance, and
                top-down tactical analytics. Calibrate this match to unlock full movement metrics.
              </p>
            )}
            {isCalibrated && !isWeak && (
              <p className="mt-1 text-xs text-slate-500">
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
                  <span className="text-slate-600">
                    Quality: <span className="font-semibold capitalize">{qualityLabel}</span>
                  </span>
                )}
                {pointCount > 0 && (
                  <span className="text-slate-600">
                    Points: <span className="font-semibold">{pointCount}</span>
                  </span>
                )}
                {avgError != null && (
                  <span className="text-slate-600">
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
            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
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
          ? "bg-green-100 text-green-700"
          : "bg-slate-100 text-slate-500"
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
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 mb-3">
        <Info size={16} className="text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-700">Workflow Status</h3>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Run analysis to unlock video review, player tracking, and tactical analytics.
        Pitch calibration is available now and recommended before analysis for accurate movement metrics.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(({ label, value, status: s, help }) => (
          <div key={label} className="flex items-start gap-1.5" title={help}>
            <span className={`mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${dotColor[s]}`} />
            <div>
              <div className="text-xs text-slate-500">{label}</div>
              <div className="flex items-center gap-1 text-xs font-semibold text-slate-600">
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
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 mb-3">
        <Shield size={16} className="text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-700">Analysis Quality</h3>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(({ label, value, ok }) => (
          <div key={label} className="flex items-start gap-1.5">
            <span className={`mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${ok ? "bg-green-500" : "bg-slate-300"}`} />
            <div>
              <div className="text-xs text-slate-500">{label}</div>
              <div className="text-xs font-semibold text-slate-700">{value}</div>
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
        <p className="mb-3 text-sm text-slate-500">No analysis has been run yet.</p>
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
          <span className="font-medium text-slate-700">
            {job.step_message || "Starting analysis…"}
          </span>
        </div>
        <div className="mb-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-blue-600 transition-all duration-500"
            style={{ width: `${job.progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-500">{job.progress}% complete</span>
          <button
            onClick={onCancel}
            className="btn-secondary border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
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
        <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4">
          <CheckCircle size={18} className="text-green-600" />
          <span className="text-sm font-medium text-green-700">Analysis complete</span>
          {job.completed_at && (
            <span className="ml-auto flex items-center gap-3">
              <span className="text-xs text-green-600">
                {new Date(job.completed_at).toLocaleString()}
              </span>
              <button
                onClick={() => setShowRerunModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-white px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50 transition"
              >
                <Play size={12} />
                Re-run Analysis
              </button>
            </span>
          )}
          {!job.completed_at && (
            <button
              onClick={() => setShowRerunModal(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-white px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50 transition"
            >
              <Play size={12} />
              Re-run Analysis
            </button>
          )}
        </div>

        {showRerunModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-800">Re-run analysis?</h3>
              <p className="mt-2 text-sm text-slate-600">
                This will start a new analysis run on the full match video.
                Previous results will be replaced once the new run completes.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  onClick={() => setShowRerunModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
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
      <div className="app-section-card bg-red-50 p-5">
        <div className="flex items-center gap-3 mb-2">
          <XCircle size={20} className="text-red-600" />
          <span className="text-sm font-medium text-red-700">Analysis failed</span>
        </div>
        {job.error_message && (
          <p className="mb-3 text-xs text-red-500">{job.error_message}</p>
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
    <div className="app-section-card bg-slate-50 p-5">
      <div className="flex items-center gap-3 mb-2">
        <Ban size={20} className="text-gray-500" />
        <span className="text-sm font-medium text-slate-600">Analysis was cancelled</span>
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
      className={`rounded-xl border p-4 ${
        isCompleted
          ? "border-amber-200 bg-amber-50/50"
          : isRunning
          ? "border-blue-200 bg-blue-50/50"
          : isFailed
          ? "border-red-200 bg-red-50/50"
          : isCancelled
          ? "border-slate-200 bg-slate-50/50"
          : "border-slate-200"
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-amber-500" />
          <h3 className="text-sm font-semibold text-slate-700">Foul Review</h3>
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
