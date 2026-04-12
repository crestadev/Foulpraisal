/**
 * Unified event / incident type configuration for timeline rendering.
 */
import {
  Target, Flag, Pause, Trophy, ArrowLeftRight, CircleAlert,
  FileText, Crosshair, TriangleAlert, Footprints, Ban, Activity,
  Monitor, Play, ShieldAlert,
} from "lucide-react";
import { createElement as h } from "react";

/* ── Tiny icon helper (14 px, inherits parent colour class) ─── */
const I = (icon) => h(icon, { size: 14, className: "inline-block" });

/* Solid-colour card rectangles — reused for yellow / red cards */
const YELLOW_RECT = h("span", { className: "inline-block h-3.5 w-2.5 rounded-[2px] bg-yellow-400" });
const RED_RECT    = h("span", { className: "inline-block h-3.5 w-2.5 rounded-[2px] bg-red-500" });

export const EVENT_TYPES = {
  // Match events
  goal:         { label: "Goal",        color: "text-emerald-500", bg: "bg-emerald-500/15", border: "border-emerald-500/30", icon: I(Target) },
  yellow_card:  { label: "Yellow Card", color: "text-yellow-500",  bg: "bg-yellow-500/15",  border: "border-yellow-500/30",  icon: YELLOW_RECT },
  red_card:     { label: "Red Card",    color: "text-red-500",     bg: "bg-red-500/15",     border: "border-red-500/30",     icon: RED_RECT },
  substitution: { label: "Substitution",color: "text-blue-500",    bg: "bg-blue-500/15",    border: "border-blue-500/30",    icon: I(ArrowLeftRight) },
  kick_off:     { label: "Kick Off",    color: "text-sky-500",     bg: "bg-sky-500/15",     border: "border-sky-500/30",     icon: I(Flag) },
  half_time:    { label: "Half Time",   color: "text-slate-400",   bg: "bg-slate-500/15",   border: "border-slate-500/30",   icon: I(Pause) },
  full_time:    { label: "Full Time",   color: "text-slate-400",   bg: "bg-slate-500/15",   border: "border-slate-500/30",   icon: I(Trophy) },
  penalty:      { label: "Penalty",     color: "text-orange-500",  bg: "bg-orange-500/15",  border: "border-orange-500/30",  icon: I(Crosshair) },
  corner:       { label: "Corner",      color: "text-teal-500",    bg: "bg-teal-500/15",    border: "border-teal-500/30",    icon: I(TriangleAlert) },
  free_kick:    { label: "Free Kick",   color: "text-indigo-500",  bg: "bg-indigo-500/15",  border: "border-indigo-500/30",  icon: I(Footprints) },
  offside:      { label: "Offside",     color: "text-purple-500",  bg: "bg-purple-500/15",  border: "border-purple-500/30",  icon: I(Ban) },
  injury:       { label: "Injury",      color: "text-rose-500",    bg: "bg-rose-500/15",    border: "border-rose-500/30",    icon: I(Activity) },
  var_check:    { label: "VAR Check",   color: "text-cyan-500",    bg: "bg-cyan-500/15",    border: "border-cyan-500/30",    icon: I(Monitor) },
  resume_play:  { label: "Resume",      color: "text-green-500",   bg: "bg-green-500/15",   border: "border-green-500/30",   icon: I(Play) },
  // Foul incidents (from LiveIncident)
  foul_review:  { label: "Foul Review", color: "text-red-400",     bg: "bg-red-500/15",     border: "border-red-500/30",     icon: I(ShieldAlert) },
};

export const EVENT_TYPE_CHOICES = Object.entries(EVENT_TYPES)
  .filter(([k]) => k !== "foul_review")
  .map(([value, { label }]) => ({ value, label }));

/** Quick action buttons shown during live capture */
export const QUICK_EVENT_TYPES = [
  "goal", "yellow_card", "red_card", "substitution",
  "kick_off", "half_time", "full_time",
];

export function getEventConfig(type) {
  return EVENT_TYPES[type] || { label: type, color: "text-slate-400", bg: "bg-slate-500/15", border: "border-slate-500/30", icon: I(FileText) };
}

export function formatOffset(sec) {
  if (sec == null) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
