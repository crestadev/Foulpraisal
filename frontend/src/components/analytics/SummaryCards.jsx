import { Users, Clock, Film, Timer } from "lucide-react";

function formatDuration(seconds) {
  if (seconds == null || isNaN(seconds)) return "—";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

const cards = [
  {
    key: "total_players",
    label: "Tracked Players",
    icon: Users,
    color: "text-blue-600",
    bg: "bg-blue-50 dark:bg-blue-900/20",
    format: (v) => v,
  },
  {
    key: "team_count",
    label: "Teams Detected",
    icon: Users,
    color: "text-purple-600",
    bg: "bg-purple-50 dark:bg-purple-900/20",
    format: (_, s) => {
      const teams = [s.team_1_count > 0, s.team_2_count > 0].filter(Boolean).length;
      return teams;
    },
  },
  {
    key: "frame_count",
    label: "Frames Processed",
    icon: Film,
    color: "text-indigo-600",
    bg: "bg-indigo-50 dark:bg-indigo-900/20",
    format: (v) => v?.toLocaleString() ?? "—",
  },
  {
    key: "duration_sec",
    label: "Video Duration",
    icon: Clock,
    color: "text-emerald-600",
    bg: "bg-emerald-50 dark:bg-emerald-900/20",
    format: (v) => (v != null ? formatDuration(v) : "—"),
  },
  {
    key: "analysis_duration_sec",
    label: "Analysis Time",
    icon: Timer,
    color: "text-amber-600",
    bg: "bg-amber-50 dark:bg-amber-900/20",
    format: (v) => (v != null ? formatDuration(v) : "—"),
  },
];

export default function SummaryCards({ summary }) {
  if (!summary) return null;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map(({ key, label, icon: Icon, color, bg, format }) => {
        const value = format(summary[key], summary);
        return (
          <div
            key={key}
            className={`flex items-center gap-3 rounded-xl ${bg} px-4 py-3`}
          >
            <Icon size={20} className={color} />
            <div>
              <div className="text-xl font-bold text-slate-800 dark:text-white">{value}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
