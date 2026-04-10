import { Shield, AlertTriangle, CheckCircle2, XCircle, Info, Activity, Target, Users, Timer, Layers, Map, Flame } from "lucide-react";
import { SectionCard } from "../ui";
import { SpeedDistanceScatter, LeaderboardBarChart } from "../charts";

export default function QualityTab({ analytics, job, playerLabels, teamNames }) {
  const a = analytics;

  if (!a) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-20 text-center shadow-sm">
        <Shield size={32} className="text-slate-300 dark:text-slate-600" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No analysis data available</p>
      </div>
    );
  }

  const isCalibrated = a.calibration_status === "calibrated";

  // Projection stats
  let projectedCount = 0, totalTracked = 0;
  if (a.pitch_positions && Array.isArray(a.pitch_positions)) {
    for (const snap of a.pitch_positions) {
      if (snap.diag) {
        projectedCount += snap.diag.projected_ok || 0;
        totalTracked += snap.diag.total_tracked || 0;
      }
    }
  }
  const avgProjected = a.pitch_positions?.length
    ? Math.round(projectedCount / a.pitch_positions.length)
    : 0;
  const avgTracked = a.pitch_positions?.length
    ? Math.round(totalTracked / a.pitch_positions.length)
    : 0;
  const projRate = avgTracked > 0 ? Math.round((avgProjected / avgTracked) * 100) : 0;

  // Overall quality score
  const checks = [
    a.summary?.total_players > 0,
    a.summary?.team_1_count > 0 && a.summary?.team_2_count > 0,
    isCalibrated,
    a.calibration_point_count >= 6,
    a.has_movement_data,
    projRate >= 60,
    !!a.trajectories,
    !!a.team_heatmaps,
    a.ball_control && (a.ball_control.team_1 > 0 || a.ball_control.team_2 > 0),
    a.summary?.frame_count > 100,
  ];
  const passCount = checks.filter(Boolean).length;
  const qualityPct = Math.round((passCount / checks.length) * 100);
  const qualityColor = qualityPct >= 80 ? "text-green-500" : qualityPct >= 50 ? "text-amber-500" : "text-red-500";
  const qualityBg = qualityPct >= 80 ? "bg-green-500/10 border-green-500/30" : qualityPct >= 50 ? "bg-amber-500/10 border-amber-500/30" : "bg-red-500/10 border-red-500/30";
  const qualityLabel = qualityPct >= 80 ? "Excellent" : qualityPct >= 50 ? "Moderate" : "Low";

  // Analysis timing
  const durationStr = a.summary?.duration_sec
    ? a.summary.duration_sec >= 60
      ? `${Math.floor(a.summary.duration_sec / 60)}m ${Math.round(a.summary.duration_sec % 60)}s`
      : `${a.summary.duration_sec}s`
    : null;
  const analysisDurStr = a.summary?.analysis_duration_sec
    ? a.summary.analysis_duration_sec >= 60
      ? `${Math.floor(a.summary.analysis_duration_sec / 60)}m ${Math.round(a.summary.analysis_duration_sec % 60)}s`
      : `${a.summary.analysis_duration_sec}s`
    : null;

  return (
    <div className="space-y-6">
      {/* Quality score hero */}
      <div className={`flex items-center gap-5 rounded-xl border p-5 ${qualityBg}`}>
        <div className="flex flex-col items-center">
          <span className={`text-3xl font-bold ${qualityColor}`}>{qualityPct}%</span>
          <span className={`text-xs font-semibold uppercase tracking-wide ${qualityColor}`}>{qualityLabel}</span>
        </div>
        <div className="h-10 w-px bg-current opacity-10" />
        <div className="flex-1 text-sm text-slate-600 dark:text-slate-300">
          <p className="font-medium">Analysis Quality Score</p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
            {passCount} of {checks.length} quality checks passed — based on detection, calibration, movement, and projection metrics.
          </p>
        </div>
      </div>

      {/* Key metrics grid */}
      <SectionCard title="Detection & Tracking" subtitle="Player and team detection results">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <MetricCard icon={Users} label="Tracked Players" value={a.summary?.total_players || 0} sub={`T1: ${a.summary?.team_1_count || 0} · T2: ${a.summary?.team_2_count || 0}`} ok={a.summary?.total_players > 0} />
          <MetricCard icon={Layers} label="Teams Detected" value={[a.summary?.team_1_count > 0, a.summary?.team_2_count > 0].filter(Boolean).length + "/2"} ok={a.summary?.team_1_count > 0 && a.summary?.team_2_count > 0} />
          <MetricCard icon={Timer} label="Frames" value={a.summary?.frame_count?.toLocaleString() || "0"} sub={durationStr ? `≈ ${durationStr} video` : null} ok={a.summary?.frame_count > 0} />
          {analysisDurStr && (
            <MetricCard icon={Activity} label="Processing Time" value={analysisDurStr} ok />
          )}
        </div>
      </SectionCard>

      <SectionCard title="Calibration & Projection" subtitle="Pitch mapping accuracy">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <MetricCard
            icon={Target}
            label="Calibration"
            value={isCalibrated ? (a.calibration_quality === "strong" ? "Strong" : a.calibration_quality === "moderate" ? "Moderate" : a.calibration_quality || "Active") : "Not Set"}
            ok={isCalibrated}
          />
          <MetricCard icon={Info} label="Points Used" value={a.calibration_point_count || 0} sub={a.calibration_point_count >= 6 ? "Good coverage" : a.calibration_point_count >= 4 ? "Minimum viable" : "Needs more"} ok={a.calibration_point_count >= 4} />
          <MetricCard icon={Map} label="Projection Rate" value={avgTracked > 0 ? `${projRate}%` : "N/A"} sub={avgTracked > 0 ? `${avgProjected}/${avgTracked} per frame` : null} ok={projRate >= 60} />
          {isCalibrated && a.calibration_avg_error != null && (
            <MetricCard icon={Target} label="Avg Reproj. Error" value={`${a.calibration_avg_error.toFixed(1)}m`} sub={a.calibration_max_error != null ? `Max: ${a.calibration_max_error.toFixed(1)}m` : null} ok={a.calibration_avg_error < 3} />
          )}
        </div>
      </SectionCard>

      <SectionCard title="Movement & Features" subtitle="Available analysis features">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <MetricCard icon={Activity} label="Speed & Distance" value={a.has_movement_data ? "Available" : "Unavailable"} ok={a.has_movement_data} />
          <MetricCard
            icon={Flame}
            label="Ball Control"
            value={a.ball_control && (a.ball_control.team_1 > 0 || a.ball_control.team_2 > 0)
              ? `${a.ball_control.team_1?.toFixed(0) ?? 0}% / ${a.ball_control.team_2?.toFixed(0) ?? 0}%`
              : "N/A"}
            sub={a.ball_control && (a.ball_control.team_1 > 0 || a.ball_control.team_2 > 0)
              ? `${teamNames?.team_1 || "T1"} / ${teamNames?.team_2 || "T2"}`
              : null}
            ok={a.ball_control && (a.ball_control.team_1 > 0 || a.ball_control.team_2 > 0)}
          />
          <MetricCard icon={Map} label="Trajectories" value={a.trajectories ? `${Object.keys(a.trajectories.players || {}).length} players` : "N/A"} ok={!!a.trajectories} />
          <MetricCard icon={Layers} label="Heatmaps" value={a.team_heatmaps ? "Available" : "N/A"} ok={!!a.team_heatmaps} />
        </div>
      </SectionCard>

      {/* Calibration warnings */}
      {a.calibration_warnings && a.calibration_warnings.length > 0 && (
        <SectionCard title="Warnings & Recommendations">
          <div className="space-y-2">
            {a.calibration_warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200/50 dark:border-amber-700/30 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-500" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Leaderboard charts */}
      {a.has_movement_data && a.leaderboards && (
        <SectionCard title="Performance Leaderboards" subtitle="Top performers by distance, speed, and sprints">
          <LeaderboardBarChart leaderboards={a.leaderboards} playerLabels={playerLabels} teamNames={teamNames} />
        </SectionCard>
      )}

      {/* Scatter plot */}
      {a.has_movement_data && (
        <SpeedDistanceScatter players={a.players} playerLabels={playerLabels} teamNames={teamNames} />
      )}

      {/* Raw JSON (dev only) */}
      {import.meta.env.DEV && job?.result_json && (
        <details className="app-section-card p-5 opacity-60">
          <summary className="cursor-pointer text-xs font-medium text-gray-400">
            Debug: Raw Analysis Data
          </summary>
          <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-gray-900 p-4 text-xs text-green-400">
            {JSON.stringify(job.result_json, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, sub, ok }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-100 dark:border-slate-600/50 bg-white dark:bg-slate-800/80 p-3.5 transition hover:shadow-md hover:border-blue-200 dark:hover:border-blue-700">
      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ok ? "bg-green-500/10 text-green-500" : "bg-slate-100 text-slate-400 dark:bg-slate-700 dark:text-slate-500"}`}>
        <Icon size={16} />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</div>
        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{value}</div>
        {sub && <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">{sub}</div>}
      </div>
    </div>
  );
}
