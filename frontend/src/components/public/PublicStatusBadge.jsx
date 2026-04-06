import { Circle } from "lucide-react";

const STATUS_STYLES = {
  live: { label: "LIVE", cls: "bg-red-500/10 text-red-600 dark:bg-red-500/15 dark:text-red-400" },
  completed: { label: "FT", cls: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400" },
  uploaded: { label: "Scheduled", cls: "bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400" },
  processing: { label: "Processing", cls: "bg-amber-500/10 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400" },
  cancelled: { label: "CANCELLED", cls: "bg-red-500/10 text-red-600 dark:bg-red-500/15 dark:text-red-400 line-through" },
};

export default function PublicStatusBadge({ status, workflowState }) {
  const effective = workflowState === "cancelled" ? "cancelled" : status;
  const st = STATUS_STYLES[effective] || STATUS_STYLES.uploaded;
  const isLive = status === "live";

  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${st.cls}`}>
      {isLive && (
        <Circle
          size={6}
          className="fill-red-500 text-red-500 animate-pulse"
        />
      )}
      {st.label}
    </span>
  );
}
