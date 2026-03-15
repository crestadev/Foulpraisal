import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from "recharts";

const COLORS = ["#3b82f6", "#ef4444", "#d1d5db"];

export default function BallControlPieChart({ ballControl }) {
  if (!ballControl) return null;
  const { team_1, team_2, unknown } = ballControl;
  if (team_1 == null && team_2 == null) return null;

  const data = [
    { name: "Team 1", value: team_1 || 0 },
    { name: "Team 2", value: team_2 || 0 },
  ];
  if ((unknown || 0) > 0) {
    data.push({ name: "Unknown", value: unknown });
  }

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold text-gray-700">Estimated Ball Control</h3>
      <p className="mb-2 text-xs text-gray-400">Proximity-based estimate</p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={90}
              paddingAngle={3}
              dataKey="value"
              label={({ name, value }) => `${name}: ${value.toFixed(1)}%`}
            >
              {data.map((_, i) => (
                <Cell key={i} fill={COLORS[i]} />
              ))}
            </Pie>
            <Tooltip formatter={(v) => `${v.toFixed(1)}%`} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
