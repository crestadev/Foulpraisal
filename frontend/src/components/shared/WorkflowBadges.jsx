/**
 * Shared constants/components for workflow status and visibility display.
 * Used by Publishing, PublicationRequests, and related pages.
 */
import { Globe, Lock, Eye } from "lucide-react";

/* ── Visibility config ── */
export const VIS = {
  private:  { label: "Private",  icon: Lock,  bg: "bg-slate-100 dark:bg-slate-700", text: "text-slate-600 dark:text-slate-300" },
  org_only: { label: "Org Only", icon: Eye,   bg: "bg-blue-50 dark:bg-blue-900/30",  text: "text-blue-700 dark:text-blue-300" },
  public:   { label: "Public",   icon: Globe, bg: "bg-emerald-50 dark:bg-emerald-900/30", text: "text-emerald-700 dark:text-emerald-300" },
};

/* ── Workflow status badge styles ── */
export const WORKFLOW_STATUS_STYLE = {
  scheduled:  "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  draft:      "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  uploaded:   "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  in_progress:"bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  live:       "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  completed:  "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  finalized:  "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  published:  "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
};

/* ── Shared components ── */
export function VisBadge({ vis }) {
  const v = VIS[vis] || VIS.private;
  const Icon = v.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${v.bg} ${v.text}`}>
      <Icon size={10} /> {v.label}
    </span>
  );
}

export function WorkflowStatusBadge({ status }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${WORKFLOW_STATUS_STYLE[status] || WORKFLOW_STATUS_STYLE.scheduled}`}>
      {(status || "scheduled").replace("_", " ")}
    </span>
  );
}
