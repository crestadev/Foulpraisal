import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

export default function PublicSectionHeader({ icon: Icon, title, count, linkTo, linkLabel }) {
  return (
    <div className="mb-5 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        {Icon && (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/80 shadow-md backdrop-blur-sm dark:bg-slate-800/80">
            <Icon size={16} className="text-blue-600 dark:text-blue-400" />
          </div>
        )}
        <h2 className="border-b-2 border-blue-500 pb-0.5 text-lg font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">{title}</h2>
        {count != null && (
          <span className="rounded-md bg-white/40 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 backdrop-blur-sm dark:bg-black/20 dark:text-white/90">
            {count}
          </span>
        )}
      </div>
      {linkTo && (
        <Link
          to={linkTo}
          className="group flex items-center gap-1 rounded-full border border-slate-200/30 bg-white/60 px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-md transition-all duration-200 hover:bg-white/80 hover:shadow-md active:scale-[0.97] dark:border-slate-600/30 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800/80"
        >
          {linkLabel || "View All"} <ChevronRight size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}
