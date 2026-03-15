import { Users, Clock, Film, Zap, Timer } from "lucide-react";

const cards = [
  {
    key: "total_players",
    label: "Tracked Players",
    icon: Users,
    color: "text-blue-600",
    bg: "bg-blue-50",
    format: (v) => v,
  },
  {
    key: "team_count",
    label: "Teams Detected",
    icon: Users,
    color: "text-purple-600",
    bg: "bg-purple-50",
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
    bg: "bg-indigo-50",
    format: (v) => v?.toLocaleString() ?? "—",
  },
  {
    key: "duration_sec",
    label: "Video Duration",
    icon: Clock,
    color: "text-emerald-600",
    bg: "bg-emerald-50",
    format: (v) => (v != null ? formatDuration(v) : "—"),
  },
  {
    key: "analysis_duration_sec",
    label: "Analysis Time",
    icon: Timer,
    color: "text-amber-600",
    bg: "bg-amber-50",
    format: (v) => (v != null ? formatDuration(v) : "—"),
  },
];

function formatDuration(sec) {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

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
              <div className="text-xl font-bold text-gray-800">{value}</div>
              <div className="text-xs text-gray-500">{label}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
