import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
  LabelList,
} from "recharts";
import { Trophy, Zap, Move } from "lucide-react";

const FALLBACK = "#6b7280";

const BOARDS = [
  { key: "top_distance", label: "Top Distance", unit: "m", icon: Move, decimals: 0 },
  { key: "top_speed", label: "Top Speed", unit: "km/h", icon: Zap, decimals: 1 },
  { key: "top_sprints", label: "Most Sprints", unit: "", icon: Trophy, decimals: 0 },
];

export default function LeaderboardBarChart({ leaderboards, playerLabels = {}, teamNames = {} }) {
  if (!leaderboards) return null;

  const hasAny = BOARDS.some(
    ({ key }) => leaderboards[key] && leaderboards[key].length > 0
  );
  if (!hasAny) return null;

  const t1Color = "#3b82f6";
  const t2Color = "#ef4444";
  const t1Name = teamNames.team_1 || "Team 1";
  const t2Name = teamNames.team_2 || "Team 2";

  return (
    <div className="space-y-4">
      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: t1Color }} />
          {t1Name}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: t2Color }} />
          {t2Name}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {BOARDS.map(({ key, label, unit, icon: Icon, decimals }) => {
          const entries = leaderboards[key] || [];
          if (entries.length === 0) return null;

          const data = entries.map((e) => {
            const pl = playerLabels[String(e.id)];
            const displayName = pl?.name || (pl?.jersey_number ? `#${pl.jersey_number}` : `#${e.id}`);
            return {
              name: displayName,
              value: Number(e.value),
              team: e.team,
            };
          });

          // Find the max name length to size Y axis
          const maxNameLen = Math.max(...data.map((d) => d.name.length), 3);
          const yWidth = Math.min(Math.max(maxNameLen * 7, 40), 90);

          return (
            <div key={key} className="rounded-xl border border-slate-100 dark:border-slate-700/50 bg-white dark:bg-slate-800 p-4">
              <h4 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <Icon size={15} className="text-slate-400" />
                {label}
              </h4>
              {unit && <p className="mb-3 text-[11px] text-slate-400">{unit}</p>}
              {!unit && <div className="mb-3" />}
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data}
                    layout="vertical"
                    margin={{ left: 0, right: 40, top: 5, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" strokeOpacity={0.06} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10, fill: "currentColor", fillOpacity: 0.4 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      dataKey="name"
                      type="category"
                      width={yWidth}
                      tick={{ fontSize: 11, fontWeight: 600, fill: "currentColor", fillOpacity: 0.7 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "currentColor", fillOpacity: 0.04 }}
                      contentStyle={{ borderRadius: 8, border: "1px solid rgba(100,116,139,0.2)", fontSize: 12 }}
                      formatter={(v) => [`${v.toFixed(decimals)}${unit ? ` ${unit}` : ""}`, label]}
                      labelFormatter={(l) => l.startsWith("#") ? `Player ${l}` : l}
                    />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={20}>
                      <LabelList
                        dataKey="value"
                        position="right"
                        formatter={(v) => `${Number(v).toFixed(decimals)}${unit ? ` ${unit}` : ""}`}
                        style={{ fontSize: 10, fontWeight: 700, fill: "currentColor", fillOpacity: 0.6 }}
                      />
                      {data.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.team === 1 ? t1Color : entry.team === 2 ? t2Color : FALLBACK}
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
    </div>
  );
}
