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
import { useState, useEffect, useMemo } from "react";
import { X, ArrowLeftRight } from "lucide-react";
import { EVENT_TYPE_CHOICES, getEventConfig } from "../../utils/live/eventConfig";

const TEAM_EVENTS = ["goal", "yellow_card", "red_card", "substitution", "penalty", "corner", "free_kick", "offside", "injury"];
const IN_PLAY_LIVE = new Set(["goal", "yellow_card", "red_card", "substitution", "penalty", "corner", "free_kick", "offside", "injury"]);
const LIVE_SINGLETONS = new Set(["half_time", "full_time"]);
const MAX_SUBS = 5;

/**
 * Derive live match phase from existing events.
 */
function deriveLiveState(events) {
  const types = new Set((events || []).map((e) => e.event_type));
  if (types.has("full_time"))
    return { state: "full_time", label: "Full Time" };
  if (types.has("half_time") && (events || []).filter(e => e.event_type === "kick_off").length >= 2)
    return { state: "second_half", label: "2nd Half" };
  if (types.has("half_time"))
    return { state: "half_time", label: "Half Time" };
  if (types.has("kick_off"))
    return { state: "first_half", label: "1st Half" };
  return { state: "pre_match", label: "Pre-match" };
}

/**
 * Check if a live event type is allowed given the current state.
 */
function checkLiveTypeAllowed(type, state, events) {
  const types = new Set((events || []).map((e) => e.event_type));
  // Singletons already used
  if (LIVE_SINGLETONS.has(type) && types.has(type))
    return { allowed: false, reason: "Already added" };
  // half_time only after kick_off
  if (type === "half_time" && !types.has("kick_off"))
    return { allowed: false, reason: "Kick off first" };
  // full_time only after half_time
  if (type === "full_time" && !types.has("half_time"))
    return { allowed: false, reason: "Add half time first" };
  // In-play events: need kick_off, not after full_time
  if (IN_PLAY_LIVE.has(type)) {
    if (!types.has("kick_off"))
      return { allowed: false, reason: "Kick off first" };
    if (state.state === "full_time")
      return { allowed: false, reason: "Match ended" };
    if (state.state === "half_time")
      return { allowed: false, reason: "Half time break" };
  }
  return { allowed: true };
}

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
  existingEvents = [],
}) {
  const [eventType, setEventType] = useState(defaultType);
  const [teamId, setTeamId] = useState(defaultTeamId);
  const [minuteOverride, setMinuteOverride] = useState(null); // null = use live time
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState("");
  const [note, setNote] = useState("");

  // Football-aware state
  const liveState = useMemo(() => deriveLiveState(existingEvents), [existingEvents]);
  const subCounts = useMemo(() => {
    const counts = {};
    (existingEvents || []).forEach((e) => {
      if (e.event_type === "substitution" && e.team)
        counts[e.team] = (counts[e.team] || 0) + 1;
    });
    return counts;
  }, [existingEvents]);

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

  // Check if current type is blocked by football rules
  const typeCheck = eventType ? checkLiveTypeAllowed(eventType, liveState, existingEvents) : { allowed: true };
  // Also check sub limit for the selected team
  const subBlocked = eventType === "substitution" && teamId && (subCounts[teamId] || 0) >= MAX_SUBS;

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
              <div className="flex items-center justify-between mb-2">
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Event Type <span className="text-red-400">*</span>
                </label>
                {/* Match state pill */}
                <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                  <span className={`h-1.5 w-1.5 rounded-full ${
                    liveState.state === "first_half" || liveState.state === "second_half" ? "bg-emerald-500 animate-pulse"
                    : liveState.state === "full_time" ? "bg-slate-400"
                    : "bg-amber-400"
                  }`} />
                  {liveState.label}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {EVENT_TYPE_CHOICES.map(({ value, label }) => {
                  const c = getEventConfig(value);
                  const check = checkLiveTypeAllowed(value, liveState, existingEvents);
                  const disabled = !check.allowed;
                  // Sub count indicator
                  let subLabel = "";
                  if (value === "substitution") {
                    const maxCount = Math.max(0, ...Object.values(subCounts));
                    if (maxCount > 0) subLabel = ` ${maxCount}/${MAX_SUBS}`;
                  }
                  return (
                    <button
                      key={value}
                      onClick={() => !disabled && setEventType(value)}
                      disabled={disabled}
                      title={check.reason || ""}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-medium border transition ${
                        disabled
                          ? "border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 text-slate-300 dark:text-slate-600 cursor-not-allowed"
                          : eventType === value
                            ? `${c.bg} ${c.color} ${c.border}`
                            : "border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-500"
                      }`}
                    >
                      <span>{c.icon}</span>
                      <span className="truncate">{label}{subLabel}</span>
                      {disabled && check.reason && <span className="text-[8px] opacity-50 truncate">{check.reason}</span>}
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
        <div className="px-5 pb-5 space-y-2">
          {/* Football rule warning */}
          {eventType && !typeCheck.allowed && (
            <p className="text-center text-xs font-medium text-amber-600 dark:text-amber-400">
              {typeCheck.reason}
            </p>
          )}
          {subBlocked && (
            <p className="text-center text-xs font-medium text-red-500">
              This team already has {MAX_SUBS} substitutions (maximum allowed).
            </p>
          )}
          <button
            onClick={handleSubmit}
            disabled={!eventType || loading || !typeCheck.allowed || subBlocked}
            className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 py-3 text-sm font-bold text-white transition disabled:opacity-40 shadow-sm"
          >
            {loading ? "Adding…" : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
