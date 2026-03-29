/**
 * EventListPanel — unified timeline list of match events + foul incidents.
 * Used in both live monitor and post-live overview.
 */
import { useState, useMemo } from "react";
import { Search, Filter } from "lucide-react";
import EventTypeBadge from "./EventTypeBadge";
import { VerdictBadge } from "./IncidentList";
import { getEventConfig, formatOffset } from "../../utils/live/eventConfig";

/**
 * Merge incidents and match events into a single sorted timeline.
 */
function mergeTimeline(incidents = [], events = []) {
  const timeline = [];

  incidents.forEach((inc) => {
    timeline.push({
      kind: "incident",
      id: `inc-${inc.id}`,
      rawId: inc.id,
      offset: inc.offset_seconds,
      timestamp: inc.created_at,
      type: "foul_review",
      data: inc,
    });
  });

  events.forEach((evt) => {
    timeline.push({
      kind: "event",
      id: `evt-${evt.id}`,
      rawId: evt.id,
      offset: evt.offset_seconds,
      timestamp: evt.event_timestamp || evt.created_at,
      type: evt.event_type,
      data: evt,
    });
  });

  timeline.sort((a, b) => {
    if (a.offset != null && b.offset != null) return a.offset - b.offset;
    return new Date(a.timestamp) - new Date(b.timestamp);
  });

  return timeline;
}

export default function EventListPanel({
  incidents = [],
  events = [],
  onSelectIncident,
  onSelectEvent,
  selectedId,
}) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const timeline = useMemo(() => mergeTimeline(incidents, events), [incidents, events]);

  const filtered = useMemo(() => {
    let items = timeline;
    if (typeFilter === "incidents") items = items.filter((t) => t.kind === "incident");
    else if (typeFilter === "events") items = items.filter((t) => t.kind === "event");
    else if (typeFilter !== "all") items = items.filter((t) => t.type === typeFilter);

    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((t) => {
        const cfg = getEventConfig(t.type);
        if (cfg.label.toLowerCase().includes(q)) return true;
        if (t.kind === "incident" && t.data.trigger_reason?.toLowerCase().includes(q)) return true;
        if (t.kind === "event") {
          if (t.data.primary_player_name?.toLowerCase().includes(q)) return true;
          if (t.data.note?.toLowerCase().includes(q)) return true;
        }
        return false;
      });
    }
    return items;
  }, [timeline, typeFilter, search]);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-700/50 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
            Timeline
            <span className="text-slate-400 dark:text-slate-500 normal-case ml-1">
              ({filtered.length})
            </span>
          </h3>
        </div>
        {/* Search */}
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events…"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>
        {/* Filter chips */}
        <div className="flex flex-wrap gap-1">
          {["all", "incidents", "events"].map((f) => (
            <button
              key={f}
              onClick={() => setTypeFilter(f)}
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium transition ${
                typeFilter === f
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600"
              }`}
            >
              {f === "all" ? "All" : f === "incidents" ? "Fouls" : "Events"}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto max-h-[60vh]">
        {filtered.length === 0 ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-400">
            No events yet
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700/40">
            {filtered.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  if (item.kind === "incident") onSelectIncident?.(item.data);
                  else onSelectEvent?.(item.data);
                }}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition ${
                  selectedId === item.id ? "bg-blue-50 dark:bg-blue-900/20" : ""
                }`}
              >
                {/* Time */}
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 w-10 shrink-0 text-right tabular-nums">
                  {formatOffset(item.offset)}
                </span>

                {/* Type badge */}
                {item.kind === "incident" ? (
                  <VerdictBadge incident={item.data} />
                ) : (
                  <EventTypeBadge type={item.type} />
                )}

                {/* Detail */}
                <div className="flex-1 min-w-0">
                  {item.kind === "incident" ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {item.data.trigger_reason || "Foul incident"}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {item.data.primary_player_name
                        ? `${item.data.primary_player_name}${item.data.secondary_player_name ? ` → ${item.data.secondary_player_name}` : ""}`
                        : item.data.note || getEventConfig(item.type).label}
                    </p>
                  )}
                  {item.data.team_detail && (
                    <p className="text-[10px] text-slate-400 truncate">
                      {item.data.team_detail.short_name?.toUpperCase()}
                    </p>
                  )}
                </div>

                {/* AI confidence for incidents */}
                {item.kind === "incident" && item.data.ai_score != null && (
                  <span className={`text-[11px] font-mono font-bold tabular-nums ${
                    item.data.ai_label === "foul" ? "text-red-400" : "text-emerald-400"
                  }`}>
                    {Math.round(item.data.ai_score * 100)}%
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
