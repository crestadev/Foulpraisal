/**
 * CreateMatchModal — shared modal to manually create a match record.
 * Used from Matches page, Upload page (inline create), and Live page (inline create).
 *
 * Props:
 *   open        — whether the modal is visible
 *   onCreated   — callback(matchData) when match is created
 *   onCancel    — close handler
 *   teams       — optional pre-loaded team list [{id, name, short_name, color}]
 *   defaults    — optional initial values { planned_source, ... }
 */
import { useState, useEffect } from "react";
import { Calendar, Trophy, FileText, Upload, Radio, HelpCircle, Users, Globe, Lock } from "lucide-react";
import { manualCreateMatch } from "../../api/matches";
import { listTeams } from "../../api/teams";

const SOURCE_OPTIONS = [
  { value: "undecided", label: "Undecided", icon: HelpCircle, desc: "Decide later" },
  { value: "upload", label: "Upload", icon: Upload, desc: "Video will be uploaded" },
  { value: "live", label: "Live", icon: Radio, desc: "Will use a live session" },
];

const VISIBILITY_OPTIONS = [
  { value: "private", label: "Private", icon: Lock },
  { value: "org_only", label: "Org Only", icon: Users },
  { value: "public", label: "Public", icon: Globe },
];

export default function CreateMatchModal({ open, onCreated, onCancel, teams: teamsProp, defaults = {} }) {
  const [title, setTitle] = useState("");
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [scheduledKickoff, setScheduledKickoff] = useState("");
  const [plannedSource, setPlannedSource] = useState(defaults.planned_source || "undecided");
  const [visibility, setVisibility] = useState("org_only");
  const [competition, setCompetition] = useState("");
  const [stage, setStage] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState(teamsProp || []);

  useEffect(() => {
    if (open && !teamsProp) {
      listTeams().then(({ data }) => setTeams(data.results || data)).catch(() => {});
    }
  }, [open, teamsProp]);

  // Reset on open
  useEffect(() => {
    if (open) {
      setTitle("");
      setHomeTeam("");
      setAwayTeam("");
      setScheduledKickoff("");
      setPlannedSource(defaults.planned_source || "undecided");
      setVisibility("org_only");
      setCompetition("");
      setStage("");
      setNotes("");
      setError("");
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError("");
    try {
      const payload = {
        title: title.trim(),
        planned_source: plannedSource,
        visibility,
      };
      if (homeTeam) payload.home_team = Number(homeTeam);
      if (awayTeam) payload.away_team = Number(awayTeam);
      if (scheduledKickoff) payload.scheduled_kickoff = scheduledKickoff;
      if (competition.trim()) payload.competition = competition.trim();
      if (stage.trim()) payload.stage = stage.trim();
      if (notes.trim()) payload.notes = notes.trim();

      const { data } = await manualCreateMatch(payload);
      onCreated(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to create match.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-6 shadow-2xl"
      >
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
          Create Match
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Set up a match record. Video or live session can be attached later.
        </p>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4">
          {/* Title */}
          <div>
            <label className="app-label">Match Title *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g. Team A vs Team B — Semi Final"
              className="app-input"
              autoFocus
            />
          </div>

          {/* Teams row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="app-label">Home Team</label>
              <select
                value={homeTeam}
                onChange={(e) => setHomeTeam(e.target.value)}
                className="app-input"
              >
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="app-label">Away Team</label>
              <select
                value={awayTeam}
                onChange={(e) => setAwayTeam(e.target.value)}
                className="app-input"
              >
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Scheduled kickoff */}
          <div>
            <label className="app-label flex items-center gap-1.5">
              <Calendar size={13} /> Scheduled Kickoff
            </label>
            <input
              type="datetime-local"
              value={scheduledKickoff}
              onChange={(e) => setScheduledKickoff(e.target.value)}
              className="app-input"
            />
          </div>

          {/* Planned source */}
          <div>
            <label className="app-label">Planned Source</label>
            <div className="flex gap-2">
              {SOURCE_OPTIONS.map(({ value, label, icon: Icon, desc }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPlannedSource(value)}
                  className={`flex-1 flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                    plannedSource === value
                      ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                      : "border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/40"
                  }`}
                >
                  <Icon size={14} />
                  <div>
                    <span className="font-medium">{label}</span>
                    <p className="text-[10px] opacity-70">{desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Visibility */}
          <div>
            <label className="app-label">Visibility</label>
            <div className="flex gap-2">
              {VISIBILITY_OPTIONS.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setVisibility(value)}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    visibility === value
                      ? value === "public"
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
                        : value === "private"
                        ? "border-slate-500 bg-slate-100 dark:bg-slate-700/50 text-slate-700 dark:text-slate-200"
                        : "border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                      : "border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/40"
                  }`}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
          </div>

          {/* Competition & Stage */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="app-label flex items-center gap-1.5">
                <Trophy size={13} /> Competition
              </label>
              <input
                value={competition}
                onChange={(e) => setCompetition(e.target.value)}
                placeholder="e.g. Premier League"
                className="app-input"
              />
            </div>
            <div>
              <label className="app-label">Stage</label>
              <input
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                placeholder="e.g. Semi Final"
                className="app-input"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="app-label flex items-center gap-1.5">
              <FileText size={13} /> Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Optional notes about this match…"
              className="app-input"
            />
          </div>
        </div>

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
            disabled={!title.trim() || saving}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "Creating…" : "Create Match"}
          </button>
        </div>
      </form>
    </div>
  );
}
