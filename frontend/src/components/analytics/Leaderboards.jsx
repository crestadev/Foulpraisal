import { Trophy, Zap, Move } from "lucide-react";

const boards = [
  {
    key: "top_distance",
    label: "Top Distance",
    unit: "m",
    icon: Move,
    decimals: 0,
  },
  {
    key: "top_speed",
    label: "Top Speed",
    unit: "km/h",
    icon: Zap,
    decimals: 1,
  },
  {
    key: "top_sprints",
    label: "Most Sprints",
    unit: "",
    icon: Trophy,
    decimals: 0,
  },
];

const teamColors = {
  1: { bg: "bg-blue-50", text: "text-blue-700", badge: "bg-blue-100" },
  2: { bg: "bg-red-50", text: "text-red-700", badge: "bg-red-100" },
};

export default function Leaderboards({ leaderboards }) {
  if (!leaderboards) return null;

  const hasAny = boards.some(
    ({ key }) => leaderboards[key] && leaderboards[key].length > 0
  );
  if (!hasAny) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {boards.map(({ key, label, unit, icon: Icon, decimals }) => {
        const entries = leaderboards[key] || [];
        if (entries.length === 0) return null;

        return (
          <div key={key} className="rounded-xl bg-white p-5 shadow-sm">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700">
              <Icon size={16} />
              {label}
            </h4>
            <div className="space-y-2">
              {entries.map((entry, i) => {
                const tc = teamColors[entry.team] || teamColors[1];
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between rounded-lg ${tc.bg} px-3 py-2`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-gray-400 w-4">
                        {i + 1}.
                      </span>
                      <span
                        className={`inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full ${tc.badge} px-1.5 text-xs font-bold ${tc.text}`}
                      >
                        #{entry.id}
                      </span>
                    </div>
                    <span className={`text-sm font-semibold ${tc.text}`}>
                      {Number(entry.value).toFixed(decimals)}
                      {unit && <span className="ml-0.5 text-xs font-normal opacity-70">{unit}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
