/**
 * chartFormatters — shared helpers for chart labels and tooltips in TeamAnalytics.
 */

/**
 * Build a meaningful chart x-axis label from a match object.
 * Priority: match title → opponent + short date.
 */
export function formatMatchLabel(match) {
  if (!match) return "?";

  // If there is a title, use it (truncated)
  if (match.title) {
    return match.title.length > 22 ? match.title.slice(0, 20) + "…" : match.title;
  }

  // Otherwise opponent + short date
  const opponent = (match.opponent || "?").slice(0, 10);
  const datePart = formatShortDate(match.date);
  return datePart ? `${opponent} • ${datePart}` : `vs ${opponent}`;
}

/**
 * Short date like "Mar 27".
 */
export function formatShortDate(d) {
  if (!d) return "";
  return new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Build a rich tooltip string for a match data point.
 */
export function formatMatchTooltipLabel(match) {
  if (!match) return "";
  const parts = [];
  if (match.title) parts.push(match.title);
  else if (match.opponent) parts.push(`vs ${match.opponent}`);
  if (match.date) parts.push(formatShortDate(match.date));
  if (match.goals_scored != null && match.goals_conceded != null) {
    parts.push(`${match.goals_scored}–${match.goals_conceded}`);
  }
  if (match.source_type) {
    parts.push(match.source_type === "live" ? "Live" : "Uploaded");
  }
  return parts.join(" • ");
}
