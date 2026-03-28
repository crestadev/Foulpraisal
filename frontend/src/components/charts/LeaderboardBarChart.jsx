import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
} from "recharts";
import { Trophy, Zap, Move } from "lucide-react";

const TEAM_COLORS = { 1: "#3b82f6", 2: "#ef4444" };
const FALLBACK = "#6b7280";

const BOARDS = [
  { key: "top_distance", label: "Top Distance (m)", icon: Move, decimals: 0 },
  { key: "top_speed", label: "Top Speed (km/h)", icon: Zap, decimals: 1 },
  { key: "top_sprints", label: "Most Sprints", icon: Trophy, decimals: 0 },
];

export default function LeaderboardBarChart({ leaderboards }) {
  if (!leaderboards) return null;

  const hasAny = BOARDS.some(
    ({ key }) => leaderboards[key] && leaderboards[key].length > 0
  );
  if (!hasAny) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {BOARDS.map(({ key, label, icon: Icon, decimals }) => {
        const entries = leaderboards[key] || [];
        if (entries.length === 0) return null;

        const data = entries.map((e) => ({
          name: `#${e.id}`,
          value: Number(e.value),
          team: e.team,
        }));

        return (
          <div key={key} className="rounded-xl bg-white p-5 shadow-sm dark:bg-slate-800">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Icon size={16} />
              {label}
            </h4>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  layout="vertical"
                  margin={{ left: 5, right: 15 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" strokeOpacity={0.1} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.5 }} />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={40}
                    tick={{ fontSize: 11, fontWeight: 600, fill: "currentColor", fillOpacity: 0.6 }}
                  />
                  <Tooltip
                    formatter={(v) => v.toFixed(decimals)}
                    labelFormatter={(l) => `Player ${l}`}
                  />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={16}>
                    {data.map((entry, i) => (
                      <Cell
                        key={i}
                        fill={TEAM_COLORS[entry.team] || FALLBACK}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      })}
    </div>
  );
}
