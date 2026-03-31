/**
 * EventTimelineBar — shared visual timeline showing match events as colored dots.
 *
 * Used by PostLiveReviewView (post-session) and LiveCaptureView (during live).
 * Supports two visual modes: "panel" (bordered card) and "inline" (minimal bar).
 */
import { getEventConfig, formatOffset } from "../../utils/live/eventConfig";

/** Map event_type → dot color class for the timeline */
const DOT_COLORS = {
  goal: "bg-emerald-500",
  yellow_card: "bg-amber-400",
  red_card: "bg-red-500",
  substitution: "bg-teal-400",
  kick_off: "bg-sky-500",
  half_time: "bg-slate-400",
  full_time: "bg-slate-500",
  penalty: "bg-purple-500",
  corner: "bg-teal-400",
  free_kick: "bg-indigo-400",
  offside: "bg-purple-400",
  injury: "bg-rose-400",
  var_check: "bg-cyan-400",
};

function getDotColor(type) {
  return DOT_COLORS[type] || "bg-slate-400";
}

export default function EventTimelineBar({
  events,
  duration,
  variant = "panel",
}) {
  const markers = (events || [])
    .filter((e) => e.offset_seconds != null && e.offset_seconds >= 0 && duration > 0)
    .map((e) => ({
      id: e.id,
      pct: Math.min(100, (e.offset_seconds / duration) * 100),
      color: getDotColor(e.event_type),
      label: getEventConfig(e.event_type).label,
      time: formatOffset(e.offset_seconds),
    }));

  if (variant === "inline") {
    return (
      <div>
        <div className="relative h-5 rounded-full bg-slate-200 dark:bg-slate-700/60 overflow-visible">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-slate-300 dark:bg-slate-600 transition-all duration-1000"
            style={{ width: "100%" }}
          />
          {markers.map((m) => (
            <div
              key={m.id}
              className="group absolute top-1/2 -translate-y-1/2 z-10"
              style={{ left: `${m.pct}%` }}
            >
              <span className={`block w-2.5 h-2.5 rounded-full ${m.color} border border-white dark:border-slate-800 shadow -ml-[5px]`} />
              <span className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-800 dark:bg-slate-600 px-1.5 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100 transition pointer-events-none">
                {m.label} · {m.time}
              </span>
            </div>
          ))}
        </div>
        <div className="flex justify-between mt-0.5 text-[10px] text-slate-400 font-mono tabular-nums">
          <span>0:00</span>
          <span>{formatOffset(duration)}</span>
        </div>
      </div>
    );
  }

  // Default: "panel" variant
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 px-4 py-3">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Event Timeline</span>
      </div>
      <div className="relative h-3 bg-slate-100 dark:bg-slate-700 rounded-full">
        {markers.map((m) => (
          <div
            key={m.id}
            className="group absolute top-1/2 -translate-y-1/2"
            style={{ left: `${m.pct}%` }}
          >
            <span className={`block w-2.5 h-2.5 rounded-full ${m.color} border border-white dark:border-slate-800 shadow-sm -ml-[5px]`} />
            <span className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-800 dark:bg-slate-600 px-1.5 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100 transition pointer-events-none">
              {m.label} · {m.time}
            </span>
          </div>
        ))}
      </div>
      <div className="flex justify-between mt-1">
        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">0:00</span>
        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">{formatOffset(duration)}</span>
      </div>
    </div>
  );
}
