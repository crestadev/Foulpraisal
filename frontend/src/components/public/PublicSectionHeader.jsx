import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

export default function PublicSectionHeader({ icon: Icon, title, count, linkTo, linkLabel }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <div className="flex items-center gap-2">
        {Icon && <Icon size={16} className="text-blue-400" />}
        <h2 className="text-lg font-bold text-white">{title}</h2>
        {count != null && (
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-400">
            {count}
          </span>
        )}
      </div>
      {linkTo && (
        <Link
          to={linkTo}
          className="flex items-center gap-0.5 text-xs font-medium text-blue-400 hover:text-blue-300"
        >
          {linkLabel || "View All"} <ChevronRight size={14} />
        </Link>
      )}
    </div>
  );
}
