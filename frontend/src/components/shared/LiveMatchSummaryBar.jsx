/**
 * LiveMatchSummaryBar — compact event summary strip for live matches inside OverviewTab.
 */
import { Target, AlertTriangle, ShieldAlert } from "lucide-react";

export default function LiveMatchSummaryBar({ liveContext }) {
  if (!liveContext?.event_summary) return null;

  const s = liveContext.event_summary;
  const items = [
    s.goals > 0 && { icon: Target, label: `${s.goals} Goal${s.goals !== 1 ? "s" : ""}`, color: "text-emerald-600 dark:text-emerald-400" },
    s.yellow_cards > 0 && { icon: AlertTriangle, label: `${s.yellow_cards} Yellow`, color: "text-yellow-600 dark:text-yellow-400" },
    s.red_cards > 0 && { icon: ShieldAlert, label: `${s.red_cards} Red`, color: "text-red-600 dark:text-red-400" },
    s.has_full_time && { icon: null, label: "Full Time", color: "text-slate-600 dark:text-slate-300" },
  ].filter(Boolean);

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
        Match Events
      </span>
      {items.map((item, i) => (
        <span key={i} className={`inline-flex items-center gap-1 text-xs font-semibold ${item.color}`}>
          {item.icon && <item.icon size={12} />}
          {item.label}
        </span>
      ))}
    </div>
  );
}
