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

const T1_COLOR = "#3b82f6";
const T2_COLOR = "#ef4444";

export default function SpeedDistanceScatter({ players, playerLabels = {}, teamNames = {} }) {
  if (!players || players.length === 0) return null;

  const t1Name = teamNames.team_1 || "Team 1";
  const t2Name = teamNames.team_2 || "Team 2";

  const team1 = players
    .filter((p) => p.team === 1 && (p.avg_speed > 0 || p.total_distance > 0))
    .map((p) => ({ x: p.total_distance, y: p.avg_speed, z: p.sprints || 1, id: p.id, label: playerLabels[String(p.id)]?.name || `#${p.id}` }));

  const team2 = players
    .filter((p) => p.team === 2 && (p.avg_speed > 0 || p.total_distance > 0))
    .map((p) => ({ x: p.total_distance, y: p.avg_speed, z: p.sprints || 1, id: p.id, label: playerLabels[String(p.id)]?.name || `#${p.id}` }));

  if (team1.length === 0 && team2.length === 0) return null;

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    const teamLabel = payload[0].name; // scatter series name
    return (
      <div className="rounded-lg bg-white px-3.5 py-2.5 text-xs shadow-lg border border-slate-200 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200">
        <p className="font-bold text-sm mb-1">{d.label}</p>
        <p className="text-slate-500 dark:text-slate-400 mb-1.5">{teamLabel}</p>
        <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
          <p>Distance: <span className="font-semibold">{d.x.toFixed(0)} m</span></p>
          <p>Avg Speed: <span className="font-semibold">{d.y.toFixed(1)} km/h</span></p>
          <p>Sprints: <span className="font-semibold">{d.z}</span></p>
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-700/50 bg-white dark:bg-slate-800 p-5">
      <h3 className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
        Player Speed vs Distance
      </h3>
      <p className="mb-4 text-[11px] text-slate-400 dark:text-slate-500">
        Bubble size reflects sprint count. Hover for details.
      </p>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.06} />
            <XAxis
              dataKey="x"
              type="number"
              name="Distance (m)"
              tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.4 }}
              axisLine={false}
              tickLine={false}
              label={{ value: "Distance (m)", position: "insideBottom", offset: -10, fontSize: 11, fill: "currentColor", fillOpacity: 0.5 }}
            />
            <YAxis
              dataKey="y"
              type="number"
              name="Avg Speed (km/h)"
              tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.4 }}
              axisLine={false}
              tickLine={false}
              label={{ value: "Avg Speed (km/h)", angle: -90, position: "insideLeft", fontSize: 11, fill: "currentColor", fillOpacity: 0.5 }}
            />
            <ZAxis dataKey="z" range={[60, 500]} name="Sprints" />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
            />
            {team1.length > 0 && (
              <Scatter name={t1Name} data={team1} fill={T1_COLOR} fillOpacity={0.75} />
            )}
            {team2.length > 0 && (
              <Scatter name={t2Name} data={team2} fill={T2_COLOR} fillOpacity={0.75} />
            )}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
