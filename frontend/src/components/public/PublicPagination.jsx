import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildPageNumbers } from "../../utils/format";

/**
 * PublicPagination — Glass-styled pagination for public pages over image backgrounds.
 * High contrast, readable on busy backgrounds, consistent with public UI.
 */
export default function PublicPagination({ page, totalPages, count, onPageChange }) {
  if (totalPages <= 1) return null;

  const pages = buildPageNumbers(page, totalPages);

  return (
    <div className="flex items-center justify-center pt-6">
      <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/50 bg-white/70 px-2 py-1.5 shadow-sm backdrop-blur-lg dark:border-slate-700/50 dark:bg-slate-900/70">
        {/* Prev */}
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-all duration-150 hover:bg-slate-200/60 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed dark:text-slate-300 dark:hover:bg-slate-700/60"
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
        </button>

        {/* Page numbers */}
        {pages.map((p, i) =>
          p === "..." ? (
            <span key={`e-${i}`} className="px-1 text-xs font-medium text-slate-400 dark:text-slate-500">…</span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              className={`inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg text-xs font-semibold transition-all duration-150 active:scale-95 ${
                p === page
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                  : "text-slate-700 hover:bg-slate-200/60 dark:text-slate-200 dark:hover:bg-slate-700/60"
              }`}
            >
              {p}
            </button>
          ),
        )}

        {/* Next */}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-all duration-150 hover:bg-slate-200/60 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed dark:text-slate-300 dark:hover:bg-slate-700/60"
          aria-label="Next page"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Item count */}
      {count != null && (
        <span className="ml-3 text-xs font-medium text-slate-500 dark:text-slate-400">{count} items</span>
      )}
    </div>
  );
}
