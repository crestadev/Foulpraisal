/**
 * EventTypeBadge — compact badge for event types.
 */
import { getEventConfig } from "../../utils/live/eventConfig";

export default function EventTypeBadge({ type, size = "sm" }) {
  const cfg = getEventConfig(type);
  const sizeClass = size === "lg"
    ? "px-3 py-1 text-xs"
    : "px-2 py-0.5 text-[11px]";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-medium ${cfg.bg} ${cfg.color} ${cfg.border} border ${sizeClass}`}>
      <span>{cfg.icon}</span>
      {cfg.label}
    </span>
  );
}
