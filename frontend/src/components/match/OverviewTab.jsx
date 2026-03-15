import { useState, useEffect } from "react";
import {
  Play,
  Loader2,
  CheckCircle,
  XCircle,
  Ban,
  Clock,
  Users,
  Film,
  Shield,
  Crosshair,
  AlertTriangle,
  ArrowRight,
  Activity,
  Info,
  Lock,
} from "lucide-react";
import { SummaryCards, BallControlBar, TeamComparison } from "../analytics";
import { SectionCard } from "../ui";
import { getCalibration } from "../../api/analysis";

export default function OverviewTab({
  match,
  job,
  analytics,
  teamNames,
  onStart,
  onCancel,
  polling,
  onNavigateTab,
}) {
  const a = analytics;

  // Fetch calibration data independently so it works pre-analysis
  const [calData, setCalData] = useState(null);
  useEffect(() => {
    if (!match?.id) return;
    getCalibration(match.id)
      .then(({ data }) => {
        const hasPoints = data.image_points && data.image_points.length > 0;
        setCalData(hasPoints ? data : null);
      })
      .catch(() => setCalData(null));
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
                Uploaded {new Date(match.created_at).toLocaleString()}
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

      {/* Calibration notice — always visible */}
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
      <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4">
        <CheckCircle size={18} className="text-green-600" />
        <span className="text-sm font-medium text-green-700">Analysis complete</span>
        {job.completed_at && (
          <span className="ml-auto text-xs text-green-600">
            {new Date(job.completed_at).toLocaleString()}
          </span>
        )}
      </div>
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
