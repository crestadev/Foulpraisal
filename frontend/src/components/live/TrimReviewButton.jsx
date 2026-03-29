/**
 * TrimReviewButton — opens the Trim Review modal.
 * Shown in both live capture and post-live review views.
 */
import { Scissors } from "lucide-react";

export default function TrimReviewButton({ onClick, disabled = false }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition"
      title="Open Trim Review — manually select a clip range for foul analysis"
    >
      <Scissors size={16} />
      Trim Review
    </button>
  );
}
