import { GitCompareArrows } from "lucide-react";

const BASE_METRICS = [
  { key: "ball_control", label: "Ball Control", unit: "%", decimals: 1 },
  { key: "player_count", label: "Players", unit: "", decimals: 0 },
];

const MOVEMENT_METRICS = [
  { key: "avg_speed", label: "Avg Speed", unit: "km/h", decimals: 1 },
  { key: "total_distance", label: "Total Distance", unit: "m", decimals: 0 },
  { key: "total_sprints", label: "Sprints", unit: "", decimals: 0 },
];

export default function TeamComparison({ teamComparison, hasMovementData, teamNames }) {
  if (!teamComparison) return null;
  const { team_1, team_2 } = teamComparison;
  if (!team_1 && !team_2) return null;

  const metrics = hasMovementData
    ? [...BASE_METRICS, ...MOVEMENT_METRICS]
    : BASE_METRICS;

  return (
    <div className="rounded-xl bg-white dark:bg-slate-800 p-5 shadow-sm">
      <h3 className="mb-4 flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
        <GitCompareArrows size={18} />
        Team Comparison
      </h3>

      {/* team name legend */}
      <div className="mb-3 flex items-center justify-between text-xs font-medium">
        <span className="rounded-full bg-blue-50 dark:bg-blue-900/30 px-2.5 py-0.5 text-blue-600 dark:text-blue-400">{teamNames?.team_1 || "Team 1"}</span>
        <span className="rounded-full bg-red-50 dark:bg-red-900/30 px-2.5 py-0.5 text-red-600 dark:text-red-400">{teamNames?.team_2 || "Team 2"}</span>
      </div>

      <div className="space-y-3">
        {metrics.map(({ key, label, unit, decimals }) => {
          const v1 = team_1?.[key] ?? 0;
          const v2 = team_2?.[key] ?? 0;
          const max = Math.max(v1, v2) || 1;

          return (
            <div key={key}>
              <div className="mb-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-blue-600">
                  {formatVal(v1, decimals)}{unit && ` ${unit}`}
                </span>
                <span className="text-slate-700 dark:text-slate-200">{label}</span>
                <span className="font-medium text-red-600">
                  {formatVal(v2, decimals)}{unit && ` ${unit}`}
                </span>
              </div>
              <div className="flex gap-1">
                <div className="flex h-2.5 flex-1 justify-end overflow-hidden rounded-l-full bg-gray-100 dark:bg-slate-700">
                  <div
                    className="h-full rounded-l-full bg-blue-400 transition-all"
                    style={{ width: `${(v1 / max) * 100}%` }}
                  />
                </div>
                <div className="flex h-2.5 flex-1 overflow-hidden rounded-r-full bg-gray-100 dark:bg-slate-700">
                  <div
                    className="h-full rounded-r-full bg-red-400 transition-all"
                    style={{ width: `${(v2 / max) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatVal(v, decimals) {
  if (v == null) return "—";
  return Number(v).toFixed(decimals);
}
