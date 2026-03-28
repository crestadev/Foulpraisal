/**
 * eventFormatters — shared helpers for match event display across
 * Post-Live Review and Live Mode timelines.
 */

/**
 * Get the full team name from the scoreboard by team ID.
 * Falls back to team abbreviation or "Unknown".
 */
export function getTeamFullName(teamId, scoreboard) {
  if (!teamId || !scoreboard) return null;
  if (scoreboard.home_team?.id === teamId) return scoreboard.home_team.name || null;
  if (scoreboard.away_team?.id === teamId) return scoreboard.away_team.name || null;
  return null;
}

/**
 * Build a Map<eventId, "H–A"> running score string for every goal event.
 * Respects cancelled goals (skips them). Returns the running score *after*
 * each goal, using scoreboard to determine which side is home/away.
 */
export function buildRunningScore(events, scoreboard) {
  const map = new Map();
  if (!events || !scoreboard) return map;

  let homeGoals = 0;
  let awayGoals = 0;

  for (const ev of events) {
    if (ev.event_type !== "goal" || ev.status === "cancelled") continue;

    if (scoreboard.home_team?.id === ev.team) {
      homeGoals += 1;
    } else if (scoreboard.away_team?.id === ev.team) {
      awayGoals += 1;
    }
    map.set(ev.id, `${homeGoals}–${awayGoals}`);
  }

  return map;
}

/**
 * Format a substitution event into a readable string.
 * e.g. "#7 off → #11 on" or "Player A off → Player B on"
 */
export function formatSubstitution(ev) {
  const off = ev.player || "?";
  const on = ev.secondary_player || "?";
  return `${off} off → ${on} on`;
}
