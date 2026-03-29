import { useState } from "react";
import { Users, AlertTriangle, ChevronUp, ChevronDown } from "lucide-react";

export default function PlayerTable({ players, hasMovementData, teamNames, playerLabels }) {
  if (!players || players.length === 0) return null;

  const t1Name = teamNames?.team_1 || "Team 1";
  const t2Name = teamNames?.team_2 || "Team 2";

  // When movement data is unavailable, show a streamlined roster
  if (!hasMovementData) {
    return <PlayerRoster players={players} t1Name={t1Name} t2Name={t2Name} playerLabels={playerLabels} />;
  }

  const team1 = players.filter((p) => p.team === 1);
  const team2 = players.filter((p) => p.team === 2);

  return (
    <div className="space-y-4">
      {[
        { label: t1Name, list: team1, accent: "blue" },
        { label: t2Name, list: team2, accent: "red" },
      ].map(
        ({ label, list, accent }) =>
          list.length > 0 && (
            <SortableTeamTable key={label} label={label} list={list} accent={accent} playerLabels={playerLabels} />
          )
      )}
    </div>
  );
}

/* Sortable team table */
const SORT_KEYS = [
  { key: "total_distance", label: "Distance (m)" },
  { key: "avg_speed", label: "Avg Speed" },
  { key: "max_speed", label: "Max Speed" },
  { key: "sprints", label: "Sprints" },
];

function SortableTeamTable({ label, list, accent, playerLabels }) {
  const [sortKey, setSortKey] = useState("total_distance");
  const [sortDesc, setSortDesc] = useState(true);

  const sorted = [...list].sort((a, b) => {
    const av = a[sortKey] || 0;
    const bv = b[sortKey] || 0;
    return sortDesc ? bv - av : av - bv;
  });

  const toggleSort = (key) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else { setSortKey(key); setSortDesc(true); }
  };

  const SortIcon = ({ k }) => {
    if (sortKey !== k) return null;
    return sortDesc
      ? <ChevronDown size={12} className="inline ml-0.5" />
      : <ChevronUp size={12} className="inline ml-0.5" />;
  };
  return (
            <div className="rounded-xl bg-white p-5 shadow-sm dark:bg-slate-800">
              <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                <Users size={18} />
                {label} Players
                <span className="ml-auto text-xs font-normal text-slate-400">{sorted.length} tracked</span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-slate-400 dark:border-slate-700">
                      <th className="py-2 pr-3">Player</th>
                      {SORT_KEYS.map(({ key, label: colLabel }) => (
                        <th
                          key={key}
                          className="py-2 pr-3 cursor-pointer select-none hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                          onClick={() => toggleSort(key)}
                        >
                          {colLabel}<SortIcon k={key} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-700">
                    {sorted.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                        <td className="py-2 pr-3">
                          <PlayerBadge id={p.id} accent={accent} name={playerLabels?.[p.id]?.name} />
                        </td>
                        <td className="py-2 pr-3 tabular-nums">
                          {p.total_distance > 0
                            ? p.total_distance.toFixed(0)
                            : <span className="text-slate-300 dark:text-slate-600" title="Insufficient calibrated samples">N/A</span>}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">
                          {p.avg_speed > 0
                            ? `${p.avg_speed.toFixed(1)} km/h`
                            : <span className="text-slate-300 dark:text-slate-600" title="Insufficient calibrated samples">N/A</span>}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">
                          {p.max_speed > 0
                            ? `${p.max_speed.toFixed(1)} km/h`
                            : <span className="text-slate-300" title="Insufficient calibrated samples">N/A</span>}
                        </td>
                        <td className="py-2 tabular-nums">
                          {p.sprints > 0
                            ? p.sprints
                            : <span className="text-slate-300" title="No sprint events detected">0</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
  );
}

/* Simplified roster when movement data is unavailable */
function PlayerRoster({ players, t1Name, t2Name, playerLabels }) {
  const team1 = players.filter((p) => p.team === 1);
  const team2 = players.filter((p) => p.team === 2);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
        <AlertTriangle size={18} className="text-amber-500 dark:text-amber-400 shrink-0" />
        <div>
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Movement metrics unavailable</p>
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Pitch calibration is required for speed, distance, and sprint data.
            Player tracking and team detection are still active.
          </p>
        </div>
      </div>
      {[
        { label: t1Name, list: team1, accent: "blue" },
        { label: t2Name, list: team2, accent: "red" },
      ].map(
        ({ label, list, accent }) =>
          list.length > 0 && (
            <div key={label} className="rounded-xl bg-white p-5 shadow-sm dark:bg-slate-800">
              <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                <Users size={18} />
                {label} — {list.length} player{list.length !== 1 ? "s" : ""} tracked
              </h3>
              <div className="flex flex-wrap gap-2">
                {list.map((p) => (
                  <PlayerBadge key={p.id} id={p.id} accent={accent} name={playerLabels?.[p.id]?.name} />
                ))}
              </div>
            </div>
          )
      )}
    </div>
  );
}

function PlayerBadge({ id, accent, name }) {
  const colors = {
    blue: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
    red: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  };
  return (
    <span
      className={`inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-bold ${colors[accent] || "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300"}`}
    >
      #{id}{name ? <span className="font-medium">{name}</span> : null}
    </span>
  );
}
