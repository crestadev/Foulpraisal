/**
 * MatchSourceBadge — indicates the source of a match.
 */
import { Upload } from "lucide-react";

export default function MatchSourceBadge({ sourceType, size = "sm" }) {
  const sizeClass = size === "xs"
    ? "text-[9px] px-1.5 py-0.5 gap-0.5"
    : "text-[10px] px-2 py-0.5 gap-1";
  const iconSize = size === "xs" ? 8 : 10;

  return (
    <span className={`inline-flex items-center rounded-full border border-slate-200 bg-slate-50 font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 ${sizeClass}`}>
      <Upload size={iconSize} /> Uploaded
    </span>
  );
}
