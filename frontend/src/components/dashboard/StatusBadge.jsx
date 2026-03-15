import {
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
} from "lucide-react";

const STATUS_CONFIG = {
  uploaded: {
    icon: Clock,
    color: "text-amber-700",
    bg: "bg-amber-50",
    border: "border-amber-200",
    label: "Uploaded",
  },
  processing: {
    icon: Loader2,
    color: "text-blue-700",
    bg: "bg-blue-50",
    border: "border-blue-200",
    label: "Processing",
    spin: true,
  },
  completed: {
    icon: CheckCircle,
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    label: "Completed",
  },
  failed: {
    icon: XCircle,
    color: "text-red-700",
    bg: "bg-red-50",
    border: "border-red-200",
    label: "Failed",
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
