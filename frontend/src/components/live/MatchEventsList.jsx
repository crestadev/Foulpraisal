/**
 * MatchEventsList — shared match events timeline with "Load More" pagination.
 *
 * Displays match events + incident decisions in a unified timeline.
 * Used in both LiveCaptureView and PostLiveReviewView.
 */
import { useState, useMemo } from "react";
import { ChevronUp, ChevronDown, ShieldAlert, ShieldCheck } from "lucide-react";
import { getEventConfig, formatOffset } from "../../utils/live/eventConfig";

const PAGE_SIZE = 8;

/* ── Time Badge ──────────────────────────────────────────────────── */

function TimeBadge({ event }) {
  const t = event.event_type;
  if (t === "kick_off")
    return <span className="w-8 text-center text-[11px] font-bold text-sky-600 dark:text-sky-400 bg-sky-100 dark:bg-sky-900/30 rounded py-0.5">KO</span>;
  if (t === "half_time")
    return <span className="w-8 text-center text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-200 dark:bg-slate-700 rounded py-0.5">HT</span>;
  if (t === "full_time")
    return <span className="w-8 text-center text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-200 dark:bg-slate-700 rounded py-0.5">FT</span>;
  if (t === "_incident")
    return <span className="w-8 text-center text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 rounded py-0.5">⚑</span>;

  const sec = event.offset_seconds;
  const min = sec != null ? `${Math.floor(sec / 60)}'` : "—";
  return <span className="w-8 text-center text-[11px] font-mono text-slate-500 dark:text-slate-400">{min}</span>;
}

/* ── Decision Badge ──────────────────────────────────────────────── */

function DecisionBadge({ decision }) {
  if (decision === "foul")
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
        <ShieldAlert size={10} /> Foul
      </span>
    );
  if (decision === "no_foul")
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
        <ShieldCheck size={10} /> No Foul
      </span>
    );
  if (decision === "dismissed")
    return (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400">
        Dismissed
      </span>
    );
  return null;
}

/* ── Main Component ──────────────────────────────────────────────── */

export default function MatchEventsList({ events = [], incidents = [], homeTeam, awayTeam, collapsible = false }) {
  const [expanded, setExpanded] = useState(!collapsible);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Merge events + incidents into a unified sorted timeline
  const items = useMemo(() => {
    const eventItems = (events || []).map((e) => ({
      ...e,
      _kind: "event",
      _sort: e.offset_seconds ?? 0,
    }));

    const incidentItems = (incidents || [])
      .filter((inc) => inc.final_decision && inc.final_decision !== "pending")
      .map((inc) => ({
        id: `inc-${inc.id}`,
        event_type: "_incident",
        offset_seconds: inc.offset_seconds,
        _kind: "incident",
        _sort: inc.offset_seconds ?? 0,
        _decision: inc.final_decision,
        _label: inc.ai_label,
        _score: inc.ai_score,
        _reason: inc.trigger_reason,
      }));

    return [...eventItems, ...incidentItems].sort((a, b) => a._sort - b._sort);
  }, [events, incidents]);

  if (!items.length) return null;

  const displayed = expanded ? items.slice(0, visibleCount) : [];
  const hasMore = visibleCount < items.length;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => collapsible && setExpanded((v) => !v)}
        className={`w-full flex items-center gap-2 px-5 py-3 border-b border-slate-200 dark:border-slate-700 ${collapsible ? "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/20" : ""}`}
      >
        <span className="text-[11px]">☰</span>
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
          Match Events
        </span>
        <span className="bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
          {items.length}
        </span>
        {collapsible && (
          <span className="ml-auto text-slate-400">
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </span>
        )}
      </button>

      {/* Body */}
      {expanded && (
        <>
          <div className="divide-y divide-slate-100 dark:divide-slate-700/40">
            {displayed.map((item) => {
              if (item._kind === "incident") {
                return (
                  <div key={item.id} className="flex items-center gap-3 px-5 py-2.5 bg-amber-50/50 dark:bg-amber-900/10">
                    <TimeBadge event={item} />
                    <ShieldAlert size={14} className="text-amber-500 shrink-0" />
                    <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        Foul Review
                      </span>
                      <DecisionBadge decision={item._decision} />
                      {item._reason && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                          — {item._reason}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                      {item.offset_seconds != null ? formatOffset(item.offset_seconds) : "—"}
                    </span>
                  </div>
                );
              }

              // Regular event
              const cfg = getEventConfig(item.event_type);
              const teamObj = item.team === homeTeam?.id ? homeTeam : item.team === awayTeam?.id ? awayTeam : null;
              const teamLabel = teamObj?.short_name?.toUpperCase() || teamObj?.name?.slice(0, 3)?.toUpperCase() || null;

              return (
                <div key={item.id} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/20 transition">
                  <TimeBadge event={item} />
                  <span className="text-sm">{cfg.icon}</span>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wide">
                      {cfg.label}
                    </span>
                    {teamLabel && (
                      <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">— {teamLabel}</span>
                    )}
                    {item.primary_player_name && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                        {item.primary_player_name}
                        {item.secondary_player_name && ` → ${item.secondary_player_name}`}
                      </p>
                    )}
                    {item.note && !item.primary_player_name && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">{item.note}</p>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                    {item.offset_seconds != null ? formatOffset(item.offset_seconds) : ""}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Load More */}
          {hasMore && (
            <button
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full py-2.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition border-t border-slate-200 dark:border-slate-700"
            >
              Load More ({items.length - visibleCount} remaining)
            </button>
          )}
        </>
      )}
    </div>
  );
}
