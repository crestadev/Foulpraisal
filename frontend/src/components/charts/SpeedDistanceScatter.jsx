import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
  ZAxis,
} from "recharts";

export default function SpeedDistanceScatter({ players }) {
  if (!players || players.length === 0) return null;

  const team1 = players
    .filter((p) => p.team === 1 && (p.avg_speed > 0 || p.total_distance > 0))
    .map((p) => ({ x: p.total_distance, y: p.avg_speed, z: p.sprints || 1, id: p.id }));

  const team2 = players
    .filter((p) => p.team === 2 && (p.avg_speed > 0 || p.total_distance > 0))
    .map((p) => ({ x: p.total_distance, y: p.avg_speed, z: p.sprints || 1, id: p.id }));

  if (team1.length === 0 && team2.length === 0) return null;

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="rounded-lg bg-white px-3 py-2 text-xs shadow-lg border dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200">
        <p className="font-semibold">Player #{d.id}</p>
        <p>Distance: {d.x.toFixed(0)} m</p>
        <p>Avg Speed: {d.y.toFixed(1)} km/h</p>
        <p>Sprints: {d.z}</p>
      </div>
    );
  };

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm dark:bg-slate-800">
      <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        Player Speed vs Distance
      </h3>
      <p className="mb-3 text-xs text-slate-400">
        Bubble size reflects sprint count
      </p>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.1} />
            <XAxis
              dataKey="x"
              type="number"
              name="Distance (m)"
              tick={{ fontSize: 11, fill: "currentColor", fillOpacity: 0.5 }}
              label={{ value: "Distance (m)", position: "insideBottom", offset: -5, fontSize: 11, fill: "currentColor", fillOpacity: 0.5 }}
            />
            <YAxis
              dataKey="y"
              type="number"
              name="Avg Speed (km/h)"
              tick={{ fontSize: 11, fill: "currentColor", fillOpacity: 0.5 }}
              label={{ value: "Avg Speed (km/h)", angle: -90, position: "insideLeft", fontSize: 11, fill: "currentColor", fillOpacity: 0.5 }}
            />
            <ZAxis dataKey="z" range={[40, 400]} name="Sprints" />
            <Tooltip content={<CustomTooltip />} />
            <Legend />
            {team1.length > 0 && (
              <Scatter name="Team 1" data={team1} fill="#3b82f6" fillOpacity={0.7} />
            )}
            {team2.length > 0 && (
              <Scatter name="Team 2" data={team2} fill="#ef4444" fillOpacity={0.7} />
            )}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
