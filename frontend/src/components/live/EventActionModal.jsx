/**
 * EventActionModal — modal for recording a match event.
 *
 * Two modes:
 *   1. Specific event (defaultType provided) — shows "Record Yellow Card" etc.
 *      Fields: team selector, live minute, player name, confirm.
 *   2. Generic (no defaultType / "correction") — shows event type grid first.
 *
 * The MINUTE field auto-ticks with live elapsed time (passed via `elapsedSeconds`).
 */
import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { EVENT_TYPE_CHOICES, getEventConfig } from "../../utils/live/eventConfig";

const TEAM_EVENTS = ["goal", "yellow_card", "red_card", "substitution", "penalty", "corner", "free_kick", "offside", "injury"];

export default function EventActionModal({
  open,
  onClose,
  onSubmit,
  homeTeam,
  awayTeam,
  defaultType = "",
  defaultTeamId = null,
  elapsedSeconds = 0,
  loading = false,
}) {
  const [eventType, setEventType] = useState(defaultType);
  const [teamId, setTeamId] = useState(defaultTeamId);
  const [minuteOverride, setMinuteOverride] = useState(null); // null = use live time
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState("");
  const [note, setNote] = useState("");

  // Reset form when modal opens
  useEffect(() => {
    if (open) {
      setEventType(defaultType);
      setTeamId(defaultTeamId);
      setMinuteOverride(null);
      setPrimary("");
      setSecondary("");
      setNote("");
    }
  }, [open, defaultType, defaultTeamId]);

  if (!open) return null;

  const isSpecific = !!eventType && eventType !== "correction";
  const cfg = isSpecific ? getEventConfig(eventType) : null;
  const showTeam = TEAM_EVENTS.includes(eventType);
  const showSecondary = eventType === "substitution" || eventType === "goal";

  // Live minute display — use override if user edited, else live elapsed
  const displaySeconds = minuteOverride != null ? minuteOverride : elapsedSeconds;
  const displayMin = Math.floor(displaySeconds / 60);
  const displaySec = Math.floor(displaySeconds % 60);

  const handleSubmit = () => {
    if (!eventType) return;
    const offsetSec = minuteOverride != null ? minuteOverride : elapsedSeconds;
    onSubmit({
      event_type: eventType,
      team_id: showTeam ? teamId : null,
      primary_player_name: primary.trim() || undefined,
      secondary_player_name: secondary.trim() || undefined,
      note: note.trim() || undefined,
      offset_seconds: offsetSec,
    });
  };

  // Team badge helper
  const TeamBadge = ({ team, selected }) => {
    if (!team) return null;
    const color = team.color || team.primary_color || "#6B7280";
    const initial = (team.short_name || team.name || "?").charAt(0).toUpperCase();
    return (
      <button
        onClick={() => setTeamId(teamId === team.id ? null : team.id)}
        className={`flex-1 flex items-center gap-2.5 rounded-xl px-4 py-3 border-2 transition ${
          selected
            ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20"
            : "border-slate-200 dark:border-slate-600 hover:border-slate-300 dark:hover:border-slate-500"
        }`}
      >
        {team.logo_url ? (
          <img src={team.logo_url} alt={initial} className="w-6 h-6 rounded-full object-cover shrink-0 bg-white" />
        ) : (
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
            style={{ backgroundColor: color }}
          >
            {initial}
          </span>
        )}
        <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          {team.short_name?.toUpperCase() || team.name}
        </span>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>

        {/* ── Header ─────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-4 bg-amber-500 dark:bg-amber-600">
          <h3 className="text-sm font-bold text-white">
            {isSpecific ? `Record ${cfg.label}` : "Add Match Event"}
          </h3>
          <button onClick={onClose} className="rounded-lg p-1 text-white/70 hover:text-white transition">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-5 space-y-5">

          {/* ── Event type grid (only when no specific type) ── */}
          {!isSpecific && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Event Type <span className="text-red-400">*</span>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {EVENT_TYPE_CHOICES.map(({ value, label }) => {
                  const c = getEventConfig(value);
                  return (
                    <button
                      key={value}
                      onClick={() => setEventType(value)}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-medium border transition ${
                        eventType === value
                          ? `${c.bg} ${c.color} ${c.border}`
                          : "border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-500"
                      }`}
                    >
                      <span>{c.icon}</span>
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Team selection ─────────────────────────────── */}
          {showTeam && (homeTeam || awayTeam) && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Team
              </label>
              <div className="flex gap-2">
                <TeamBadge team={homeTeam} selected={teamId === homeTeam?.id} />
                <TeamBadge team={awayTeam} selected={teamId === awayTeam?.id} />
              </div>
            </div>
          )}

          {/* ── Minute (live-ticking) ─────────────────────── */}
          {eventType && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Time
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={minuteOverride != null ? minuteOverride : Math.floor(elapsedSeconds)}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    setMinuteOverride(isNaN(v) ? 0 : Math.max(0, v));
                  }}
                  onFocus={() => {
                    if (minuteOverride == null) setMinuteOverride(Math.floor(elapsedSeconds));
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-3 text-lg font-mono font-bold text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none tabular-nums"
                />
                {minuteOverride == null && (
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono tabular-nums">
                    {displayMin}:{String(displaySec).padStart(2, "0")} live
                  </span>
                )}
              </div>
            </div>
          )}

          {/* ── Player name ───────────────────────────────── */}
          {showTeam && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                {eventType === "substitution" ? "Player Off" : eventType === "goal" ? "Scorer" : "Player"} (optional)
              </label>
              <input
                type="text"
                value={primary}
                onChange={(e) => setPrimary(e.target.value)}
                placeholder="Name or #number"
                maxLength={120}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          {/* ── Secondary player (sub on / assist) ────────── */}
          {showSecondary && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                {eventType === "substitution" ? "Player On" : "Assist"} (optional)
              </label>
              <input
                type="text"
                value={secondary}
                onChange={(e) => setSecondary(e.target.value)}
                placeholder="Name or #number"
                maxLength={120}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          {/* ── Note (only in generic mode) ───────────────── */}
          {!isSpecific && eventType && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Note</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note…"
                rows={2}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:border-blue-500 focus:outline-none resize-none"
              />
            </div>
          )}
        </div>

        {/* ── Confirm button ─────────────────────────────── */}
        <div className="px-5 pb-5">
          <button
            onClick={handleSubmit}
            disabled={!eventType || loading}
            className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 py-3 text-sm font-bold text-white transition disabled:opacity-40 shadow-sm"
          >
            {loading ? "Adding…" : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
