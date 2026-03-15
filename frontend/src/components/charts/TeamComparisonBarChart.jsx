import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

const BASE_METRICS = [
  { key: "ball_control", label: "Ball Control (%)", decimals: 1 },
  { key: "player_count", label: "Players", decimals: 0 },
];

const MOVEMENT_METRICS = [
  { key: "avg_speed", label: "Avg Speed (km/h)", decimals: 1 },
  { key: "total_distance", label: "Total Distance (m)", decimals: 0 },
  { key: "total_sprints", label: "Sprints", decimals: 0 },
];

export default function TeamComparisonBarChart({ teamComparison, hasMovementData }) {
  if (!teamComparison) return null;
  const { team_1, team_2 } = teamComparison;
  if (!team_1 && !team_2) return null;

  const METRICS = hasMovementData
    ? [...BASE_METRICS, ...MOVEMENT_METRICS]
    : BASE_METRICS;

  const data = METRICS.map(({ key, label }) => ({
    metric: label,
    "Team 1": team_1?.[key] ?? 0,
    "Team 2": team_2?.[key] ?? 0,
  }));

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm">
      <h3 className="mb-2 text-sm font-semibold text-gray-700">Team Comparison</h3>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 20, right: 20 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 11 }} />
            <YAxis
              dataKey="metric"
              type="category"
              width={130}
              tick={{ fontSize: 11 }}
            />
            <Tooltip />
            <Legend />
            <Bar dataKey="Team 1" fill="#3b82f6" radius={[0, 4, 4, 0]} barSize={14} />
            <Bar dataKey="Team 2" fill="#ef4444" radius={[0, 4, 4, 0]} barSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
