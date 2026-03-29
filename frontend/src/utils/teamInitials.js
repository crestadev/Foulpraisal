/**
 * Derive initials from a team name for fallback logo display.
 *
 * Rules:
 *  - Split on spaces, take first letter of first two words.
 *  - Single-word names → first two letters.
 *  - Always uppercase.
 *
 * Examples:
 *  "Manchester United" → "MU"
 *  "Nepal Police Club"  → "NP"
 *  "Arsenal"            → "AR"
 */
export function getTeamInitials(name) {
  if (!name) return "??";
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return words[0].substring(0, 2).toUpperCase();
}
