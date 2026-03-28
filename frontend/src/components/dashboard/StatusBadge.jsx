import {
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  Radio,
} from "lucide-react";

const STATUS_CONFIG = {
  uploaded: {
    icon: Clock,
    color: "text-amber-700 dark:text-amber-300",
    bg: "bg-amber-50 dark:bg-amber-900/30",
    border: "border-amber-200 dark:border-amber-800/60",
    label: "Saved",
  },
  processing: {
    icon: Loader2,
    color: "text-blue-700 dark:text-blue-300",
    bg: "bg-blue-50 dark:bg-blue-900/30",
    border: "border-blue-200 dark:border-blue-800/60",
    label: "Processing",
    spin: true,
  },
  completed: {
    icon: CheckCircle,
    color: "text-emerald-700 dark:text-emerald-300",
    bg: "bg-emerald-50 dark:bg-emerald-900/30",
    border: "border-emerald-200 dark:border-emerald-800/60",
    label: "Completed",
  },
  failed: {
    icon: XCircle,
    color: "text-red-700 dark:text-red-300",
    bg: "bg-red-50 dark:bg-red-900/30",
    border: "border-red-200 dark:border-red-800/60",
    label: "Failed",
  },
  live: {
    icon: Radio,
    color: "text-rose-700 dark:text-rose-300",
    bg: "bg-rose-50 dark:bg-rose-900/30",
    border: "border-rose-200 dark:border-rose-800/60",
    label: "Running",
  },
};

export { STATUS_CONFIG };

export default function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.uploaded;
  const Icon = cfg.icon;

  return (
    <span
      className={`status-badge ${cfg.bg} ${cfg.color} border ${cfg.border}`}
    >
      <Icon size={13} className={cfg.spin ? "animate-spin" : ""} />
      {cfg.label}
    </span>
  );
}
