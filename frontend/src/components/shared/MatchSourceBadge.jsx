/**
 * MatchSourceBadge — indicates the source of a match (upload vs live).
 */
import { Upload, Radio } from "lucide-react";

const CONFIG = {
  live: {
    icon: Radio,
    label: "Live Source",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
  },
  upload: {
    icon: Upload,
    label: "Uploaded",
    classes: "border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
  },
};

export default function MatchSourceBadge({ sourceType, size = "sm" }) {
  const cfg = CONFIG[sourceType] || CONFIG.upload;
  const Icon = cfg.icon;
  const sizeClass = size === "xs"
    ? "text-[9px] px-1.5 py-0.5 gap-0.5"
    : "text-[10px] px-2 py-0.5 gap-1";
  const iconSize = size === "xs" ? 8 : 10;

  return (
    <span className={`inline-flex items-center rounded-full border font-medium ${cfg.classes} ${sizeClass}`}>
      <Icon size={iconSize} /> {cfg.label}
    </span>
  );
}
