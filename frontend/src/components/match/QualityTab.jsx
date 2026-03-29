import { Shield, AlertTriangle } from "lucide-react";
import { SectionCard } from "../ui";
import { SpeedDistanceScatter, LeaderboardBarChart } from "../charts";

export default function QualityTab({ analytics, job }) {
  const a = analytics;

  if (!a) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-20 text-center shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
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

  return (
    <div className="space-y-6">
      {/* Full quality card */}
      <SectionCard title="Analysis Quality Assessment" subtitle="Detailed quality metrics from the analysis pipeline">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <QItem label="Tracked Players" value={a.summary?.total_players > 0 ? `${a.summary.total_players}` : "0"} ok={a.summary?.total_players > 0} />
          <QItem label="Teams Detected" value={`${[a.summary?.team_1_count > 0, a.summary?.team_2_count > 0].filter(Boolean).length}`} ok={a.summary?.team_1_count > 0} />
          <QItem label="Calibration" value={isCalibrated ? (a.calibration_quality || "active") : "Not calibrated"} ok={isCalibrated} />
          <QItem label="Calibration Points" value={a.calibration_point_count || "0"} ok={a.calibration_point_count >= 4} />
          <QItem label="Projection" value={avgTracked > 0 ? `${avgProjected}/${avgTracked} per frame` : "N/A"} ok={avgProjected > 0} />
          <QItem label="Movement Metrics" value={a.has_movement_data ? "Available" : "Unavailable"} ok={a.has_movement_data} />
          <QItem label="Ball Control" value={
            a.ball_control
              ? `T1 ${a.ball_control.team_1?.toFixed(0) ?? 0}% / T2 ${a.ball_control.team_2?.toFixed(0) ?? 0}%`
              : "N/A"
          } ok={a.ball_control && (a.ball_control.team_1 > 0 || a.ball_control.team_2 > 0)} />
          {isCalibrated && a.calibration_avg_error != null && (
            <QItem label="Reprojection Error" value={`${a.calibration_avg_error.toFixed(1)}m avg`} ok={a.calibration_avg_error < 3} />
          )}
          <QItem label="Trajectories" value={a.trajectories ? `${Object.keys(a.trajectories.players || {}).length} players` : "N/A"} ok={!!a.trajectories} />
          <QItem label="Heatmaps" value={a.team_heatmaps ? "Available" : "N/A"} ok={!!a.team_heatmaps} />
          <QItem label="Frames Processed" value={a.summary?.frame_count?.toLocaleString() || "0"} ok={a.summary?.frame_count > 0} />
        </div>
      </SectionCard>

      {/* Calibration warnings */}
      {a.calibration_warnings && a.calibration_warnings.length > 0 && (
        <SectionCard title="Warnings">
          <div className="space-y-2">
            {a.calibration_warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Advanced charts */}
      {a.has_movement_data && (
        <>
          <SpeedDistanceScatter players={a.players} />
          <LeaderboardBarChart leaderboards={a.leaderboards} />
        </>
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

function QItem({ label, value, ok }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-slate-100 dark:border-slate-600/60 bg-slate-50/50 dark:bg-slate-800/50 p-3 transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
      <span className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${ok ? "bg-green-500" : "bg-slate-300 dark:bg-slate-600"}`} />
      <div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
        <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{value}</div>
      </div>
    </div>
  );
}
