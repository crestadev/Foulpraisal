/**
 * MatchEventsTab — Workspace tab for managing match events.
 *
 * Features:
 * - Synced video player with visible playback time
 * - "Add event at current time" flow
 * - Event list (sorted by timestamp ascending)
 * - Edit/delete actions per event
 * - Works for both live and upload matches
 */
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Plus, Trash2, Edit3, Clock, SkipBack, SkipForward,
  Check, X, AlertTriangle, Film, Eye, EyeOff,
  Flag, Target, Pause, Trophy, ArrowLeftRight, FileText, CircleAlert,
} from "lucide-react";
import { listMatchEvents, createMatchEvent, updateMatchEvent, deleteMatchEvent } from "../../api/matches";

/* ── Event type config ────────────────────────────────────────── */

/* Styled icon badges — each returns a small coloured circle with a Lucide icon */
const IconBadge = ({ bg, children }) => (
  <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${bg}`}>{children}</span>
);

const EVENT_ICONS = {
  kickoff_first_half:  <IconBadge bg="bg-blue-100 dark:bg-blue-900/40"><Flag size={14} className="text-blue-600 dark:text-blue-400" /></IconBadge>,
  half_time:           <IconBadge bg="bg-slate-100 dark:bg-slate-700"><Pause size={14} className="text-slate-500 dark:text-slate-400" /></IconBadge>,
  kickoff_second_half: <IconBadge bg="bg-blue-100 dark:bg-blue-900/40"><Flag size={14} className="text-blue-600 dark:text-blue-400" /></IconBadge>,
  full_time:           <IconBadge bg="bg-amber-100 dark:bg-amber-900/40"><Trophy size={14} className="text-amber-600 dark:text-amber-400" /></IconBadge>,
  goal:                <IconBadge bg="bg-emerald-100 dark:bg-emerald-900/40"><Target size={14} className="text-emerald-600 dark:text-emerald-400" /></IconBadge>,
  yellow_card:         <span className="inline-flex h-7 w-5 items-center justify-center rounded-sm bg-yellow-400 shadow-sm" />,
  red_card:            <span className="inline-flex h-7 w-5 items-center justify-center rounded-sm bg-red-500 shadow-sm" />,
  substitution:        <IconBadge bg="bg-indigo-100 dark:bg-indigo-900/40"><ArrowLeftRight size={14} className="text-indigo-600 dark:text-indigo-400" /></IconBadge>,
  foul_review:         <IconBadge bg="bg-orange-100 dark:bg-orange-900/40"><CircleAlert size={14} className="text-orange-600 dark:text-orange-400" /></IconBadge>,
  note:                <IconBadge bg="bg-slate-100 dark:bg-slate-700"><FileText size={14} className="text-slate-500 dark:text-slate-400" /></IconBadge>,
};

/* Tiny inline versions for the pill buttons in the form */
const PILL_ICONS = {
  kickoff_first_half:  <Flag size={12} />,
  half_time:           <Pause size={12} />,
  kickoff_second_half: <Flag size={12} />,
  full_time:           <Trophy size={12} />,
  goal:                <Target size={12} />,
  yellow_card:         <span className="inline-block h-3 w-2 rounded-[1px] bg-yellow-400" />,
  red_card:            <span className="inline-block h-3 w-2 rounded-[1px] bg-red-500" />,
  substitution:        <ArrowLeftRight size={12} />,
  foul_review:         <CircleAlert size={12} />,
  note:                <FileText size={12} />,
};

const EVENT_TYPES = [
  { value: "kickoff_first_half", label: "Kick Off 1H", singleton: true, group: "marker" },
  { value: "half_time",          label: "Half Time",   singleton: true, group: "marker" },
  { value: "kickoff_second_half",label: "Kick Off 2H", singleton: true, group: "marker" },
  { value: "full_time",          label: "Full Time",   singleton: true, group: "marker" },
  { value: "goal",               label: "Goal",        group: "action" },
  { value: "yellow_card",        label: "Yellow",      group: "action" },
  { value: "red_card",           label: "Red",         group: "action" },
  { value: "substitution",       label: "Sub",         group: "action" },
  { value: "foul_review",        label: "Foul",        group: "action" },
  { value: "note",               label: "Note",        group: "other" },
];

const TEAM_REQUIRED = new Set(["goal", "yellow_card", "red_card", "substitution", "foul_review"]);
const PLAYER_TYPES  = new Set(["goal", "yellow_card", "red_card", "substitution", "foul_review"]);
const MARKER_TYPES  = new Set(["kickoff_first_half", "half_time", "kickoff_second_half", "full_time"]);

const STATUS_LABELS = { draft: "Draft", confirmed: "Confirmed", hidden: "Hidden" };
const STATUS_COLORS = {
  draft: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  confirmed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  hidden: "bg-slate-100 text-slate-500 dark:bg-slate-700/40 dark:text-slate-400",
};

function fmtTime(sec) {
  if (sec == null) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function fmtMinute(sec) {
  if (sec == null) return "-";
  return `${Math.floor(sec / 60)}'`;
}

const INPUT = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm transition-colors focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:focus:ring-blue-900/40";
const GLASS = "rounded-xl border border-slate-200/40 bg-white/60 shadow-sm backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-800/60";

/* Max substitutions per team per match (IFAB Law 3) */
const MAX_SUBS = 5;
const IN_PLAY_TYPES = new Set(["goal", "yellow_card", "red_card", "substitution", "foul_review"]);

/**
 * Derive the current match state from the event list.
 * Returns { state, label, color, nextMarker }
 */
function deriveMatchState(events) {
  const types = new Set(
    events.filter((e) => e.status !== "hidden").map((e) => e.event_type),
  );
  if (types.has("full_time"))
    return { state: "full_time", label: "Full Time", color: "bg-slate-500", nextMarker: null };
  if (types.has("kickoff_second_half"))
    return { state: "second_half", label: "2nd Half", color: "bg-emerald-500", nextMarker: "full_time" };
  if (types.has("half_time"))
    return { state: "half_time", label: "Half Time", color: "bg-amber-500", nextMarker: "kickoff_second_half" };
  if (types.has("kickoff_first_half"))
    return { state: "first_half", label: "1st Half", color: "bg-emerald-500", nextMarker: "half_time" };
  return { state: "pre_match", label: "Pre-match", color: "bg-slate-400", nextMarker: "kickoff_first_half" };
}

/**
 * Get sub counts per team: { [teamId]: number }
 */
function getSubCounts(events) {
  const counts = {};
  events.forEach((e) => {
    if (e.event_type === "substitution" && e.team && e.status !== "hidden") {
      counts[e.team] = (counts[e.team] || 0) + 1;
    }
  });
  return counts;
}

/**
 * Determine whether an event type is allowed in the given match state.
 * Returns { allowed: bool, reason?: string }
 */
function checkTypeAllowed(eventType, matchState, existingTypes, isEdit) {
  // Singletons already used
  if (!isEdit && EVENT_TYPES.find((t) => t.value === eventType)?.singleton && existingTypes.includes(eventType)) {
    return { allowed: false, reason: "Already added" };
  }
  // Notes allowed in any state
  if (eventType === "note") return { allowed: true };

  const s = matchState.state;

  // Markers: only the next expected marker is allowed
  if (MARKER_TYPES.has(eventType)) {
    if (matchState.nextMarker === eventType) return { allowed: true };
    if (s === "pre_match" && eventType !== "kickoff_first_half")
      return { allowed: false, reason: "Add Kick Off 1H first" };
    if (s === "first_half" && eventType === "kickoff_second_half")
      return { allowed: false, reason: "Add Half Time first" };
    if (s === "full_time")
      return { allowed: false, reason: "Match ended" };
    return { allowed: false, reason: "Not yet" };
  }

  // In-play events
  if (IN_PLAY_TYPES.has(eventType)) {
    if (s === "pre_match") return { allowed: false, reason: "Kick off first" };
    if (s === "half_time") return { allowed: false, reason: "Half time break" };
    if (s === "full_time") return { allowed: false, reason: "Match ended" };
    return { allowed: true };
  }

  return { allowed: true };
}

/* ── Match State Badge ─────────────────────────────────────────── */

function MatchStateBadge({ matchState, subCounts, teams }) {
  const subsInfo = teams
    .filter((t) => t.id)
    .map((t) => ({ name: t.name, count: subCounts[t.id] || 0 }));

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* State pill */}
      <div className="flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${matchState.color} ${matchState.state === "first_half" || matchState.state === "second_half" ? "animate-pulse" : ""}`} />
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{matchState.label}</span>
      </div>
      {/* Sub counts */}
      {subsInfo.some((s) => s.count > 0) && (
        <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
          {subsInfo.map((s) => (
            <span key={s.name} className={s.count >= MAX_SUBS ? "text-red-500 font-semibold" : ""}>
              <ArrowLeftRight size={10} className="mr-0.5 inline" />
              {s.name} {s.count}/{MAX_SUBS}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Event Form ────────────────────────────────────────────────── */

function EventForm({ matchId, teams, currentTime, editingEvent, onSaved, onCancel, existingTypes, matchState, subCounts }) {
  const isEdit = !!editingEvent;
  // Smart default: if a marker is the next expected step, default to it; otherwise goal
  const smartDefault = matchState.nextMarker && MARKER_TYPES.has(matchState.nextMarker)
    ? matchState.nextMarker
    : (matchState.state === "first_half" || matchState.state === "second_half") ? "goal" : "note";
  const [eventType, setEventType] = useState(editingEvent?.event_type || smartDefault);
  const [offsetSeconds, setOffsetSeconds] = useState(
    editingEvent?.offset_seconds ?? currentTime ?? 0,
  );
  const [matchMinute, setMatchMinute] = useState(
    editingEvent?.match_minute ?? (currentTime != null ? Math.floor(currentTime / 60) : 0),
  );
  const [teamId, setTeamId] = useState(editingEvent?.team || "");
  const [playerName, setPlayerName] = useState(editingEvent?.primary_player_name || "");
  const [secondaryName, setSecondaryName] = useState(editingEvent?.secondary_player_name || "");
  const [note, setNote] = useState(editingEvent?.note || "");
  const [isPublic, setIsPublic] = useState((editingEvent?.status || "confirmed") === "confirmed");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const needsTeam   = TEAM_REQUIRED.has(eventType);
  const needsPlayer = PLAYER_TYPES.has(eventType);
  const isMarker    = MARKER_TYPES.has(eventType);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const payload = {
      event_type: eventType,
      offset_seconds: parseFloat(offsetSeconds) || 0,
      match_minute: parseInt(matchMinute) || 0,
      team: needsTeam ? (teamId || null) : null,
      primary_player_name: needsPlayer ? playerName : "",
      secondary_player_name: eventType === "substitution" ? secondaryName : "",
      note,
      status: isPublic ? "confirmed" : "draft",
    };
    try {
      if (isEdit) {
        await updateMatchEvent(matchId, editingEvent.id, payload);
      } else {
        await createMatchEvent(matchId, payload);
      }
      onSaved();
    } catch (err) {
      const data = err.response?.data;
      const msg = data?.detail
        || (typeof data === "object" ? Object.values(data).flat().join(", ") : null)
        || "Failed to save event.";
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={`${GLASS} overflow-hidden`}>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200/30 bg-gradient-to-r from-blue-50/80 to-indigo-50/50 px-4 py-3 dark:border-slate-700/30 dark:from-blue-950/30 dark:to-indigo-950/20">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
            {isEdit ? <Edit3 size={14} /> : <Plus size={14} />}
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-800 dark:text-white">
              {isEdit ? "Edit Event" : "New Event"}
            </h4>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              at {fmtTime(offsetSeconds)} ({fmtMinute(offsetSeconds)})
            </p>
          </div>
        </div>
        <button type="button" onClick={onCancel} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300">
          <X size={16} />
        </button>
      </div>

      {error && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-900/20 dark:text-red-400">
          <AlertTriangle size={14} className="shrink-0" /> {error}
        </div>
      )}

      <div className="space-y-4 p-4">
        {/* ── Event type pill grid ── */}
        <div>
          <label className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">What happened?</label>

          {/* Match flow markers */}
          <p className="mb-1 text-[10px] font-medium text-slate-400 dark:text-slate-500">Match flow</p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {EVENT_TYPES.filter(t => t.group === "marker").map((t) => {
              const check = checkTypeAllowed(t.value, matchState, existingTypes, isEdit);
              const disabled = !check.allowed;
              const selected = eventType === t.value;
              const isNext = matchState.nextMarker === t.value;
              return (
                <button
                  key={t.value} type="button" disabled={disabled}
                  onClick={() => !disabled && setEventType(t.value)}
                  title={check.reason || ""}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition
                    ${selected
                      ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm dark:border-blue-400 dark:bg-blue-900/40 dark:text-blue-300"
                      : disabled
                        ? "border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-600"
                        : isNext
                          ? "border-blue-300 bg-blue-50/50 text-blue-600 ring-1 ring-blue-200 dark:border-blue-700 dark:bg-blue-900/20 dark:text-blue-400 dark:ring-blue-800"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    }`}
                >
                  {PILL_ICONS[t.value]} {t.label}
                  {disabled && check.reason && <span className="ml-0.5 text-[9px] opacity-50">{check.reason}</span>}
                  {isNext && !selected && <span className="ml-0.5 text-[9px] text-blue-500">next</span>}
                </button>
              );
            })}
          </div>

          {/* Action events */}
          <p className="mb-1 text-[10px] font-medium text-slate-400 dark:text-slate-500">Events</p>
          <div className="flex flex-wrap gap-1.5">
            {EVENT_TYPES.filter(t => t.group !== "marker").map((t) => {
              const check = checkTypeAllowed(t.value, matchState, existingTypes, isEdit);
              const disabled = !check.allowed;
              const selected = eventType === t.value;
              let extraLabel = "";
              if (t.value === "substitution" && Object.keys(subCounts).length > 0) {
                const maxCount = Math.max(...Object.values(subCounts));
                if (maxCount > 0) extraLabel = ` (${maxCount}/${MAX_SUBS})`;
              }
              return (
                <button
                  key={t.value} type="button" disabled={disabled}
                  onClick={() => !disabled && setEventType(t.value)}
                  title={check.reason || ""}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition
                    ${selected
                      ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm dark:border-blue-400 dark:bg-blue-900/40 dark:text-blue-300"
                      : disabled
                        ? "border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-600"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    }`}
                >
                  {PILL_ICONS[t.value]} {t.label}{extraLabel}
                  {disabled && check.reason && <span className="ml-0.5 text-[9px] opacity-50">{check.reason}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Timestamp ── */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              <Clock size={10} className="mr-1 inline" />Video Time (s)
            </label>
            <input
              type="number" step="any" min="0"
              value={offsetSeconds}
              onChange={(e) => {
                setOffsetSeconds(e.target.value);
                setMatchMinute(Math.floor(parseFloat(e.target.value || 0) / 60));
              }}
              className={INPUT}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Match Minute</label>
            <input type="number" min="0" value={matchMinute} onChange={(e) => setMatchMinute(e.target.value)} className={INPUT} />
          </div>
        </div>

        {/* ── Team toggle buttons ── */}
        {needsTeam && teams.length > 0 && (
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Team *</label>
            <div className="grid grid-cols-2 gap-2">
              {teams.map((t) => {
                const selected = String(teamId) === String(t.id);
                return (
                  <button
                    key={t.id} type="button"
                    onClick={() => setTeamId(selected ? "" : t.id)}
                    className={`flex items-center justify-center gap-2 rounded-lg border-2 px-4 py-2.5 text-sm font-semibold transition
                      ${selected
                        ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm dark:border-blue-400 dark:bg-blue-900/30 dark:text-blue-300"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-500"
                      }`}
                  >
                    {selected && <Check size={14} />}
                    {t.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Player names (only for relevant types) ── */}
        {needsPlayer && (
          <div className={`grid gap-3 ${eventType === "substitution" ? "grid-cols-2" : "grid-cols-1"}`}>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {eventType === "substitution" ? "Player Out" : "Player"}
              </label>
              <input type="text" value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder="Player name" className={INPUT} />
            </div>
            {eventType === "substitution" && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Player In</label>
                <input type="text" value={secondaryName} onChange={(e) => setSecondaryName(e.target.value)} placeholder="Replacement" className={INPUT} />
              </div>
            )}
          </div>
        )}

        {/* ── Note ── */}
        {!isMarker && (
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Note</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" className={INPUT} />
          </div>
        )}

        {/* ── Footer: status toggle + actions ── */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-700/40">
          <button
            type="button"
            onClick={() => setIsPublic(!isPublic)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              isPublic
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400"
                : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-400"
            }`}
          >
            {isPublic ? <Eye size={12} /> : <EyeOff size={12} />}
            {isPublic ? "Public" : "Draft"}
          </button>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700">
              Cancel
            </button>
            <button
              type="submit" disabled={saving || (needsTeam && !teamId)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              <Check size={14} /> {saving ? "Saving..." : isEdit ? "Update" : "Add Event"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

/* ── Delete Confirmation ───────────────────────────────────────── */

function DeleteConfirm({ eventLabel, onConfirm, onCancel, loading }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50/80 px-4 py-2.5 dark:border-red-800/40 dark:bg-red-950/20">
      <AlertTriangle size={16} className="shrink-0 text-red-500" />
      <p className="flex-1 text-xs text-red-700 dark:text-red-400">
        Delete <span className="font-semibold">{eventLabel}</span> ?
      </p>
      <button onClick={onCancel} disabled={loading} className="rounded-md px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-white dark:hover:bg-slate-700">
        No
      </button>
      <button onClick={onConfirm} disabled={loading} className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50">
        {loading ? "..." : "Yes, delete"}
      </button>
    </div>
  );
}

/* ── Main MatchEventsTab ───────────────────────────────────────── */

export default function MatchEventsTab({ match }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const videoRef = useRef(null);

  const videoUrl = match?.video;
  const teams = (match?.team_assignments || [])
    .map((a) => ({ id: a.team, name: a.team_name, slot: a.slot }))
    .filter((t) => t.id);

  const loadEvents = useCallback(async () => {
    try {
      const { data } = await listMatchEvents(match.id);
      setEvents(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [match.id]);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  // Video time tracking
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const onTime = () => setCurrentTime(vid.currentTime);
    vid.addEventListener("timeupdate", onTime);
    return () => vid.removeEventListener("timeupdate", onTime);
  }, [videoUrl]);

  function seekTo(sec) {
    if (videoRef.current) {
      videoRef.current.currentTime = sec;
      setCurrentTime(sec);
    }
  }

  function handleAddAtCurrentTime() {
    if (videoRef.current) videoRef.current.pause();
    setEditingEvent(null);
    setShowForm(true);
  }

  function handleEdit(event) {
    setEditingEvent(event);
    setShowForm(true);
    if (event.offset_seconds != null) seekTo(event.offset_seconds);
  }

  async function handleDelete(eventId) {
    setDeletingId(eventId);
    try {
      await deleteMatchEvent(match.id, eventId);
      setConfirmDeleteId(null);
      loadEvents();
    } catch {
      // silent
    } finally {
      setDeletingId(null);
    }
  }

  function handleSaved() {
    setShowForm(false);
    setEditingEvent(null);
    loadEvents();
  }

  const existingTypes = events.filter((e) => e.status !== "hidden").map((e) => e.event_type);

  // Football-aware state
  const matchState = deriveMatchState(events);
  const subCounts = getSubCounts(events);

  // Stats summary
  const confirmed = events.filter(e => e.status === "confirmed");
  const goalCount = confirmed.filter(e => e.event_type === "goal").length;
  const cardCount = confirmed.filter(e => ["yellow_card", "red_card"].includes(e.event_type)).length;

  return (
    <div className="space-y-4">
      {/* ── Video Player ── */}
      {videoUrl ? (
        <div className={GLASS}>
          <video ref={videoRef} src={videoUrl} controls className="w-full rounded-t-xl" />
          <div className="flex items-center gap-2 px-4 py-2.5">
            {/* Seek buttons */}
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-600 overflow-hidden">
              <button onClick={() => seekTo(Math.max(0, currentTime - 5))} className="border-r border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700">
                <SkipBack size={11} className="inline" /> 5s
              </button>
              <button onClick={() => seekTo(Math.max(0, currentTime - 1))} className="border-r border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700">
                1s
              </button>
              <button onClick={() => seekTo(currentTime + 1)} className="border-r border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700">
                1s
              </button>
              <button onClick={() => seekTo(currentTime + 5)} className="px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-700">
                5s <SkipForward size={11} className="inline" />
              </button>
            </div>

            {/* Current time badge */}
            <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 dark:bg-slate-700">
              <Clock size={11} className="text-slate-400" />
              <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{fmtTime(currentTime)}</span>
            </div>

            <div className="flex-1" />

            {/* Add event CTA */}
            <button
              onClick={handleAddAtCurrentTime}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 hover:shadow-md active:scale-[0.98]"
            >
              <Plus size={13} /> Add event at {fmtTime(currentTime)}
            </button>
          </div>
        </div>
      ) : (
        /* No video state */
        <div className={`${GLASS} p-8 text-center`}>
          <Film size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-500 dark:text-slate-400">No video available</p>
          <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">You can still add match events manually.</p>
          <button
            onClick={() => { setEditingEvent(null); setShowForm(true); }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Plus size={14} /> Add Event
          </button>
        </div>
      )}

      {/* ── Event Form ── */}
      {showForm && (
        <EventForm
          matchId={match.id}
          teams={teams}
          currentTime={currentTime}
          editingEvent={editingEvent}
          existingTypes={existingTypes}
          matchState={matchState}
          subCounts={subCounts}
          onSaved={handleSaved}
          onCancel={() => { setShowForm(false); setEditingEvent(null); }}
        />
      )}

      {/* ── Quick-add strip (when form closed + video present) ── */}
      {!showForm && videoUrl && (
        <button
          onClick={() => { setEditingEvent(null); setShowForm(true); }}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 py-3 text-sm font-medium text-slate-400 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:hover:border-blue-600 dark:hover:text-blue-400"
        >
          <Plus size={14} /> Add Event
        </button>
      )}

      {/* ── Event List ── */}
      <div className={GLASS}>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/30 px-4 py-3 dark:border-slate-700/30">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white">Match Timeline</h3>
            {events.length > 0 && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                {events.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-4">
            <MatchStateBadge matchState={matchState} subCounts={subCounts} teams={teams} />
            {confirmed.length > 0 && (
              <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                {goalCount > 0 && <span className="flex items-center gap-1"><Target size={11} className="text-emerald-500" /> {goalCount}</span>}
                {cardCount > 0 && <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-1.5 rounded-[1px] bg-yellow-400" /> {cardCount}</span>}
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Eye size={11} /> {confirmed.length} public
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          </div>
        ) : events.length === 0 ? (
          <div className="py-12 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-700">
              <FileText size={20} className="text-slate-400 dark:text-slate-500" />
            </div>
            <p className="mt-2 text-sm font-medium text-slate-500 dark:text-slate-400">No events yet</p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              {videoUrl
                ? "Play the video, pause at key moments, then click Add Event."
                : "Add match events to build the public timeline."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100/50 dark:divide-slate-700/30">
            {events.map((ev) => (
              <div key={ev.id}>
                {/* Delete confirmation inline */}
                {confirmDeleteId === ev.id ? (
                  <div className="px-3 py-2">
                    <DeleteConfirm
                      eventLabel={`${ev.event_type_display || ev.event_type.replace(/_/g, " ")} at ${fmtMinute(ev.offset_seconds)}`}
                      onConfirm={() => handleDelete(ev.id)}
                      onCancel={() => setConfirmDeleteId(null)}
                      loading={deletingId === ev.id}
                    />
                  </div>
                ) : (
                  <div
                    className={`group flex items-center gap-3 px-4 py-2.5 transition hover:bg-blue-50/40 dark:hover:bg-slate-700/20 ${ev.status === "hidden" ? "opacity-30" : ""}`}
                  >
                    {/* Timestamp — clickable to seek */}
                    <button
                      onClick={() => ev.offset_seconds != null && seekTo(ev.offset_seconds)}
                      className="w-12 shrink-0 text-right text-xs font-semibold tabular-nums text-blue-600 transition hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                      title={ev.offset_seconds != null ? `Jump to ${fmtTime(ev.offset_seconds)}` : ""}
                    >
                      {ev.match_minute != null ? `${ev.match_minute}'` : fmtMinute(ev.offset_seconds)}
                    </button>

                    {/* Vertical line accent */}
                    <div className={`h-8 w-0.5 shrink-0 rounded-full ${ev.status === "confirmed" ? "bg-blue-400/60" : "bg-slate-200 dark:bg-slate-600"}`} />

                    {/* Icon */}
                    {EVENT_ICONS[ev.event_type] || <IconBadge bg="bg-slate-100 dark:bg-slate-700"><FileText size={14} className="text-slate-400" /></IconBadge>}

                    {/* Info */}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-700 dark:text-white">
                        {ev.event_type_display || ev.event_type.replace(/_/g, " ")}
                        {ev.primary_player_name && (
                          <span className="font-normal text-slate-500 dark:text-slate-400"> — {ev.primary_player_name}</span>
                        )}
                        {ev.secondary_player_name && (
                          <span className="font-normal text-slate-400 dark:text-slate-500"> ➜ {ev.secondary_player_name}</span>
                        )}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                        {ev.team_name && <span className="font-medium">{ev.team_name}</span>}
                        {ev.note && <span className="italic truncate max-w-[180px]">{ev.note}</span>}
                      </div>
                    </div>

                    {/* Status badge */}
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_COLORS[ev.status] || STATUS_COLORS.draft}`}>
                      {STATUS_LABELS[ev.status] || ev.status}
                    </span>

                    {/* Actions (visible on hover) */}
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <button
                        onClick={() => handleEdit(ev)}
                        className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300"
                        title="Edit"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(ev.id)}
                        className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
