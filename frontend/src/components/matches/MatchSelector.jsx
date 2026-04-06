/**
 * MatchSelector — dropdown to pick an existing draft/scheduled match, or create a new one inline.
 *
 * Props:
 *   value         — selected match id (or null)
 *   onChange       — callback(matchId | null)
 *   onCreateNew    — callback() to open CreateMatchModal
 *   matches        — array of available matches [{id, title, status, team_1_name, team_2_name, scheduled_kickoff}]
 *   loading        — whether matches are loading
 *   label          — optional label text
 */
import { ClipboardList, Plus } from "lucide-react";

export default function MatchSelector({ value, onChange, onCreateNew, matches = [], loading, label }) {
  return (
    <div>
      {label && <label className="app-label">{label}</label>}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <ClipboardList size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <select
            value={value || ""}
            onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
            disabled={loading}
            className="app-input pl-9"
          >
            <option value="">
              {loading ? "Loading matches…" : "— Create new match with upload —"}
            </option>
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
                {m.status === "scheduled" && m.scheduled_kickoff
                  ? ` (${new Date(m.scheduled_kickoff).toLocaleDateString()})`
                  : ` (${m.status})`}
              </option>
            ))}
          </select>
        </div>
        {onCreateNew && (
          <button
            type="button"
            onClick={onCreateNew}
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition"
            title="Create a new match record first"
          >
            <Plus size={14} /> New Match
          </button>
        )}
      </div>
    </div>
  );
}
