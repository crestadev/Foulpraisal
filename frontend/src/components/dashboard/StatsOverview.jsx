import { Link } from "react-router-dom";
import { Film, Loader2, CheckCircle, XCircle } from "lucide-react";

const STAT_CARDS = [
  {
    key: "total",
    label: "Total Matches",
    sub: "stored in workspace",
    icon: Film,
    color: "text-slate-600 dark:text-slate-400",
    bg: "bg-slate-50 dark:bg-slate-700/50",
    border: "border-slate-200 dark:border-slate-600/60",
    ring: "hover:ring-slate-300 dark:hover:ring-slate-500",
    link: "/matches",
  },
  {
    key: "processing",
    label: "Processing",
    sub: "currently analyzing",
    icon: Loader2,
    color: "text-blue-600 dark:text-blue-400",
    bg: "bg-blue-50 dark:bg-blue-900/30",
    border: "border-blue-200 dark:border-blue-800/60",
    ring: "hover:ring-blue-300 dark:hover:ring-blue-700",
    spin: true,
    link: "/matches",
  },
  {
    key: "completed",
    label: "Completed",
    sub: "ready for review",
    icon: CheckCircle,
    color: "text-emerald-600 dark:text-emerald-400",
    bg: "bg-emerald-50 dark:bg-emerald-900/30",
    border: "border-emerald-200 dark:border-emerald-800/60",
    ring: "hover:ring-emerald-300 dark:hover:ring-emerald-700",
    link: "/matches",
  },
  {
    key: "failed",
    label: "Failed",
    sub: "require attention",
    icon: XCircle,
    color: "text-red-600 dark:text-red-400",
    bg: "bg-red-50 dark:bg-red-900/30",
    border: "border-red-200 dark:border-red-800/60",
    ring: "hover:ring-red-300 dark:hover:ring-red-700",
    link: "/matches",
  },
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
      {STAT_CARDS.map(({ key, label, sub, icon: Icon, color, bg, border, ring, spin, link }) => {
        const inner = (
          <>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {label}
                </p>
                <p className="mt-1 text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {counts[key]}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{sub}</p>
              </div>
              <div className={`rounded-xl ${bg} p-2.5`}>
                <Icon size={20} className={`${color} ${spin && counts[key] > 0 ? "animate-spin" : ""}`} />
              </div>
            </div>
          </>
        );

        return link ? (
          <Link
            key={key}
            to={link}
            className={`rounded-2xl border ${border} ${bg} px-4 py-4 transition ring-1 ring-transparent ${ring} hover:shadow-sm`}
          >
            {inner}
          </Link>
        ) : (
          <div key={key} className={`rounded-2xl border ${border} ${bg} px-4 py-4`}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
