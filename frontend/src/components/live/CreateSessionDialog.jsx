/**
 * CreateSessionDialog — modal to enter session/match name and visibility before starting.
 * Role-aware: referees get a simplified flow (fixture required, no visibility, no create-match).
 */
import { useState, useEffect } from "react";
import { Lock, Users, Globe } from "lucide-react";
import MatchSelector from "../matches/MatchSelector";
import { listAvailableMatches, listMatches } from "../../api/matches";

const VISIBILITY_OPTIONS = [
  {
    value: "private",
    label: "Private",
    icon: Lock,
    desc: "Only you and Org Admins can see this session.",
    color: "text-slate-600 dark:text-slate-300",
    activeBorder: "border-slate-500",
    activeBg: "bg-slate-100 dark:bg-slate-700/50",
  },
  {
    value: "org_only",
    label: "Organization Only",
    icon: Users,
    desc: "Everyone in your organization with access can watch.",
    color: "text-blue-600 dark:text-blue-400",
    activeBorder: "border-blue-500",
    activeBg: "bg-blue-50 dark:bg-blue-900/30",
  },
  {
    value: "public",
    label: "Public",
    icon: Globe,
    desc: "Visible on the public site while live.",
    color: "text-emerald-600 dark:text-emerald-400",
    activeBorder: "border-emerald-500",
    activeBg: "bg-emerald-50 dark:bg-emerald-900/30",
  },
];

export default function CreateSessionDialog({ open, onConfirm, onCancel, loading, userRole }) {
  const isOfficial = userRole === "referee";
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState("private");
  const [selectedMatchId, setSelectedMatchId] = useState(null);
  const [availableMatches, setAvailableMatches] = useState([]);
  const [loadingMatches, setLoadingMatches] = useState(false);


  useEffect(() => {
    if (!open) return;
    setName("");
    setVisibility("private");
    setSelectedMatchId(null);
    let cancelled = false;
    setLoadingMatches(true);
    // Officials see only their assigned matches; admins/CM see draft/scheduled matches
    const fetchFn = isOfficial ? listMatches : listAvailableMatches;
    fetchFn(isOfficial ? "all" : undefined)
      .then(({ data }) => { if (!cancelled) setAvailableMatches(data.results ?? data); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingMatches(false); });
    return () => { cancelled = true; };
  }, [open, isOfficial]);

  // Auto-name session from selected fixture for officials
  useEffect(() => {
    if (isOfficial && selectedMatchId) {
      const match = availableMatches.find((m) => m.id === selectedMatchId);
      if (match) setName(match.title || `Session — Match #${match.id}`);
    }
  }, [isOfficial, selectedMatchId, availableMatches]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const sessionName = name.trim() || "Live Session";
    onConfirm(sessionName, isOfficial ? "private" : visibility, selectedMatchId || undefined);
    setName("");
    setVisibility("private");
    setSelectedMatchId(null);
  };

  const canSubmit = isOfficial
    ? !!selectedMatchId  // officials MUST select a fixture
    : !!name.trim();     // others just need a name

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-6 shadow-2xl"
      >
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
          New Live Session
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {isOfficial
            ? "Select the fixture you're covering. The session will be linked automatically."
            : "Enter a name for this session (e.g. the match being reviewed)."
          }
        </p>

        {/* Official flow: fixture selector is primary */}
        {isOfficial ? (
          <div className="mt-4">
            <MatchSelector
              value={selectedMatchId}
              onChange={setSelectedMatchId}
              matches={availableMatches}
              loading={loadingMatches}
              label="Select Assigned Fixture *"
            />
            {availableMatches.length === 0 && !loadingMatches && (
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                No fixtures assigned to you. Ask your competition manager to assign you to a fixture.
              </p>
            )}
            {/* Show auto-generated name as read-only */}
            {name && (
              <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-4 py-2.5">
                <p className="text-xs text-slate-400 dark:text-slate-500">Session name</p>
                <p className="text-sm text-slate-700 dark:text-slate-200">{name}</p>
              </div>
            )}
          </div>
        ) : (
          <>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Team A vs Team B"
              maxLength={200}
              autoFocus
              className="mt-4 w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
            />

            {/* Optional match selector */}
            <div className="mt-4">
              <MatchSelector
                value={selectedMatchId}
                onChange={setSelectedMatchId}
                matches={availableMatches}
                loading={loadingMatches}
                label="Link to Match (optional)"
              />
              <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                Need a new fixture? <a href="/app/fixtures/create" target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:text-blue-600 underline">Create one here</a>.
              </p>
            </div>

            {/* Visibility selector */}
            <div className="mt-4">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                Session Visibility
              </label>
              <div className="space-y-2">
                {VISIBILITY_OPTIONS.map(({ value, label, icon: Icon, desc, color, activeBorder, activeBg }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setVisibility(value)}
                    className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
                      visibility === value
                        ? `${activeBorder} ${activeBg}`
                        : "border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/40"
                    }`}
                  >
                    <Icon size={16} className={`mt-0.5 shrink-0 ${visibility === value ? color : "text-slate-400"}`} />
                    <div>
                      <span className={`text-sm font-medium ${visibility === value ? color : "text-slate-700 dark:text-slate-300"}`}>
                        {label}
                      </span>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-4 py-2 text-sm text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit || loading}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Creating…" : "Create Session"}
          </button>
        </div>
      </form>
    </div>
  );
}
