import { Film, Loader2, CheckCircle, XCircle } from "lucide-react";

const STAT_CARDS = [
  { key: "total", label: "Total Matches", icon: Film, color: "text-slate-600", bg: "bg-slate-50" },
  { key: "processing", label: "Processing", icon: Loader2, color: "text-blue-600", bg: "bg-blue-50" },
  { key: "completed", label: "Completed", icon: CheckCircle, color: "text-emerald-600", bg: "bg-emerald-50" },
  { key: "failed", label: "Failed", icon: XCircle, color: "text-red-600", bg: "bg-red-50" },
];

export default function StatsOverview({ matches }) {
  const counts = {
    total: matches.length,
    processing: matches.filter((m) => m.status === "processing").length,
    completed: matches.filter((m) => m.status === "completed").length,
    failed: matches.filter((m) => m.status === "failed").length,
  };

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {STAT_CARDS.map(({ key, label, icon: Icon, color, bg }) => (
        <div
          key={key}
          className={`rounded-2xl border border-slate-200 ${bg} px-4 py-4`}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {label}
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {counts[key]}
              </p>
            </div>
            <div className={`rounded-xl ${bg} p-2`}>
              <Icon size={20} className={color} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
