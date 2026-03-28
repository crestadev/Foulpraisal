/**
 * matchEventDisplay.js
 *
 * Shared display utilities for live match events:
 *  - Event type config (label, icon text, colors)
 *  - Minute formatting
 *  - Team chip data derivation
 *  - Scoreboard summary derivation (for quick reads without an API call)
 *
 * These are pure utilities — no React, no side effects.
 */

// ─── Event Type Config ───────────────────────────────────────────────────────

export const MATCH_EVENT_CONFIG = {
  goal: {
    label: "Goal",
    abbrev: "G",
    iconText: "⚽",
    color: "text-green-400",
    bgClass: "bg-green-900/30",
    borderClass: "border-green-700/50",
    needsTeam: true,
    needsPlayer: true,
  },
  yellow_card: {
    label: "Yellow Card",
    abbrev: "YC",
    iconText: "🟨",
    color: "text-yellow-400",
    bgClass: "bg-yellow-900/20",
    borderClass: "border-yellow-700/40",
    needsTeam: true,
    needsPlayer: true,
  },
  red_card: {
    label: "Red Card",
    abbrev: "RC",
    iconText: "🟥",
    color: "text-red-400",
    bgClass: "bg-red-900/20",
    borderClass: "border-red-700/40",
    needsTeam: true,
    needsPlayer: true,
  },
  substitution: {
    label: "Sub",
    abbrev: "SUB",
    iconText: "↔",
    color: "text-blue-400",
    bgClass: "bg-blue-900/20",
    borderClass: "border-blue-700/40",
    needsTeam: true,
    needsPlayer: true,
    hasSecondary: true, // secondary_player_name = player going off
  },
  score_correction: {
    label: "Score Correction",
    abbrev: "CORR",
    iconText: "✏",
    color: "text-purple-400",
    bgClass: "bg-purple-900/20",
    borderClass: "border-purple-700/40",
    needsTeam: false,
    needsPlayer: false,
    isCorrection: true,
  },
  kickoff: {
    label: "Kick Off",
    abbrev: "KO",
    iconText: "KO",
    color: "text-slate-300",
    bgClass: "bg-slate-800",
    borderClass: "border-slate-600",
    isPhase: true,
    needsTeam: false,
    needsPlayer: false,
  },
  half_time: {
    label: "Half Time",
    abbrev: "HT",
    iconText: "HT",
    color: "text-slate-300",
    bgClass: "bg-slate-800",
    borderClass: "border-slate-600",
    isPhase: true,
    needsTeam: false,
    needsPlayer: false,
  },
  second_half_start: {
    label: "2nd Half",
    abbrev: "2H",
    iconText: "2H",
    color: "text-slate-300",
    bgClass: "bg-slate-800",
    borderClass: "border-slate-600",
    isPhase: true,
    needsTeam: false,
    needsPlayer: false,
  },
  full_time: {
    label: "Full Time",
    abbrev: "FT",
    iconText: "FT",
    color: "text-slate-300",
    bgClass: "bg-slate-800",
    borderClass: "border-slate-600",
    isPhase: true,
    needsTeam: false,
    needsPlayer: false,
  },
};

export function getEventConfig(eventType) {
  return MATCH_EVENT_CONFIG[eventType] || {
    label: eventType,
    abbrev: "?",
    iconText: "?",
    color: "text-slate-400",
    bgClass: "bg-slate-800",
    borderClass: "border-slate-600",
    needsTeam: false,
    needsPlayer: false,
  };
}

// ─── Phase labels ─────────────────────────────────────────────────────────────

export const PHASE_LABELS = {
  pre_match: "Pre-Match",
  first_half: "1st Half",
  half_time: "HT",
  second_half: "2nd Half",
  full_time: "FT",
};

export function getPhaseLabel(phase) {
  return PHASE_LABELS[phase] || phase || "—";
}

// ─── Sort ordering ────────────────────────────────────────────────────────────

/**
 * Return a numeric sort key for an event's match-minute position.
 *
 * Phase events have no stored minute, so we assign synthetic values that
 * place them at their natural chronological position in the timeline:
 *   KO → 0, HT → 45, 2nd Half → 46, FT → 90
 *
 * Score corrections and other events with a null minute go to 999.
 */
const PHASE_SORT_MINUTE = {
  kickoff: 0,
  half_time: 45,
  second_half_start: 46,
  full_time: 90,
};

export function getSortMinute(event) {
  if (event.minute != null) return event.minute;
  return PHASE_SORT_MINUTE[event.event_type] ?? 999;
}

// ─── Minute formatting ────────────────────────────────────────────────────────

/**
 * Returns a display string for the minute column in the timeline.
 * Phase-change events get their abbrev; regular events get "N'" or "—".
 */
export function formatEventMinute(event) {
  if (event.minute != null) return `${event.minute}'`;
  const phaseAbbrevs = {
    kickoff: "KO",
    half_time: "HT",
    second_half_start: "2H",
    full_time: "FT",
  };
  return phaseAbbrevs[event.event_type] || "—";
}

// ─── Team chip data ───────────────────────────────────────────────────────────

/**
 * Get display name and color class for a team side in the context of a session.
 */
export function getTeamChipData(teamSide, homeTeamName, awayTeamName) {
  if (!teamSide) return null;
  if (teamSide === "home") {
    return {
      name: homeTeamName || "Home",
      colorClass: "bg-blue-800/40 text-blue-300 border border-blue-700/40",
    };
  }
  return {
    name: awayTeamName || "Away",
    colorClass: "bg-orange-800/40 text-orange-300 border border-orange-700/40",
  };
}

// ─── Event description formatting ────────────────────────────────────────────

/**
 * Build a compact one-line description for a match event, e.g.:
 *   "Goal — NP • Messi"
 *   "Sub — IND • #7 on / #11 off"
 *   "Score Correction → 2-1"
 */
export function formatEventDescription(event, homeTeamName, awayTeamName) {
  const cfg = getEventConfig(event.event_type);
  const teamName = event.team_side === "home"
    ? (homeTeamName || "Home")
    : event.team_side === "away"
      ? (awayTeamName || "Away")
      : null;

  if (event.event_type === "score_correction") {
    const meta = event.meta || {};
    return `Correction → ${meta.home_score ?? "?"}-${meta.away_score ?? "?"}`;
  }

  let desc = cfg.label;
  if (teamName) desc += ` — ${teamName}`;

  if (event.event_type === "substitution") {
    if (event.player_name) desc += ` • ${event.player_name} on`;
    if (event.secondary_player_name) desc += ` / ${event.secondary_player_name} off`;
  } else if (event.player_name) {
    desc += ` • ${event.player_name}`;
  }

  return desc;
}

// ─── Quick client-side scoreboard derivation ─────────────────────────────────

/**
 * Derive the scoreboard from a local array of match events (client-side).
 * Used when API scoreboard has not yet refreshed after an event creation.
 *
 * Returns the same shape as the server's /scoreboard/ endpoint.
 */
export function deriveScoreboardFromEvents(events, homeTeamName = "Home", awayTeamName = "Away") {
  const active = [...events]
    .filter((e) => e.status === "active")
    .sort((a, b) => {
      const am = getSortMinute(a);
      const bm = getSortMinute(b);
      return am !== bm ? am - bm : new Date(a.created_at) - new Date(b.created_at);
    });

  let homeScore = 0, awayScore = 0;
  let homeYc = 0, awayYc = 0;
  let homeRc = 0, awayRc = 0;
  let homeSubs = 0, awaySubs = 0;
  let phase = "pre_match";
  let lastMinute = null;

  for (const ev of active) {
    const side = ev.team_side;
    switch (ev.event_type) {
      case "goal":
        if (side === "home") homeScore++; else awayScore++;
        if (ev.minute != null) lastMinute = ev.minute;
        break;
      case "score_correction": {
        const m = ev.meta || {};
        homeScore = parseInt(m.home_score ?? homeScore, 10);
        awayScore = parseInt(m.away_score ?? awayScore, 10);
        break;
      }
      case "yellow_card":
        if (side === "home") homeYc++; else awayYc++;
        if (ev.minute != null) lastMinute = ev.minute;
        break;
      case "red_card":
        if (side === "home") homeRc++; else awayRc++;
        if (ev.minute != null) lastMinute = ev.minute;
        break;
      case "substitution":
        if (side === "home") homeSubs++; else awaySubs++;
        break;
      case "kickoff":    phase = "first_half"; break;
      case "half_time":  phase = "half_time"; break;
      case "second_half_start": phase = "second_half"; break;
      case "full_time":  phase = "full_time"; break;
      default: break;
    }
  }

  return {
    home_team_name: homeTeamName,
    away_team_name: awayTeamName,
    home_score: homeScore,
    away_score: awayScore,
    home_yc: homeYc,
    away_yc: awayYc,
    home_rc: homeRc,
    away_rc: awayRc,
    home_subs: homeSubs,
    away_subs: awaySubs,
    phase,
    last_minute: lastMinute,
  };
}
