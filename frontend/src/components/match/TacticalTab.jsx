import { PitchMap, TrajectoryMap, TeamHeatmap } from "../analytics";
import { Crosshair } from "lucide-react";

export default function TacticalTab({ analytics, teamNames }) {
  const a = analytics;

  if (!a) {
    return (
      <EmptyTactical message="No analysis data available." />
    );
  }

  const hasPitch = a.pitch_positions && a.pitch_positions.length > 0;
  const hasTrajectories = !!a.trajectories;
  const hasHeatmaps = !!a.team_heatmaps;
  const hasAnything = hasPitch || hasTrajectories || hasHeatmaps;

  if (!hasAnything) {
    return (
      <EmptyTactical
        message="No tactical data available."
        hint={
          a.calibration_status !== "calibrated"
            ? "Calibrate the pitch to unlock top-down views, trajectories, and heatmaps."
            : "Re-run the analysis to generate tactical data."
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {hasPitch && (
        <PitchMap
          pitchPositions={a.pitch_positions}
          pitchDimensions={a.pitch_dimensions}
          calibrationStatus={a.calibration_status}
          calibrationWarnings={a.calibration_warnings}
          calibrationPointCount={a.calibration_point_count}
          calibrationQuality={a.calibration_quality}
          calibrationAvgError={a.calibration_avg_error}
          calibrationMaxError={a.calibration_max_error}
          teamNames={teamNames}
        />
      )}

      {hasTrajectories && (
        <TrajectoryMap
          trajectories={a.trajectories}
          pitchDimensions={a.pitch_dimensions}
          calibrationStatus={a.calibration_status}
          teamNames={teamNames}
        />
      )}

      {hasHeatmaps && (
        <TeamHeatmap
          teamHeatmaps={a.team_heatmaps}
          pitchDimensions={a.pitch_dimensions}
          calibrationStatus={a.calibration_status}
          teamNames={teamNames}
        />
      )}
    </div>
  );
}

function EmptyTactical({ message, hint }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-20 text-center shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
      <Crosshair size={32} className="text-slate-300 dark:text-slate-600" />
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{message}</p>
      {hint && <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm">{hint}</p>}
    </div>
  );
}
