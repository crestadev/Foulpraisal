/**
 * CreateMatchWizard — inline multi-step wizard for creating an upload match.
 * Steps: 1) Fixture Basics  2) Visibility  3) Review & Create
 * After creation, navigates to MatchDetail for analysis / calibration / review.
 */
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronLeft, ChevronRight, Check, AlertCircle, Loader2,
  Users, Trophy, MapPin, Calendar, FileText, Lock, Eye, Globe, UserCheck,
} from "lucide-react";
import { manualCreateMatch } from "../../api/matches";
import { listTeams } from "../../api/teams";
import { listMembers } from "../../api/organization";
import useAccess from "../../hooks/useAccess";
import useSubscriptionGate from "../../hooks/useSubscriptionGate";
import { SubscriptionGateModal } from "../../components/ui";
import { fromDateTimeLocalValue } from "../../utils/format";

const STEPS = [
  { id: 1, label: "Match Details" },
  { id: 2, label: "Assign Personnel" },
  { id: 3, label: "Visibility" },
  { id: 4, label: "Review" },
];

export default function CreateMatchWizard({ onClose }) {
  const navigate = useNavigate();
  const { roleName } = useAccess();
  const { canUse, gate, gateModal } = useSubscriptionGate();
  const isOrgAdmin = roleName === "org_admin";
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState([]);
  const [members, setMembers] = useState([]);

  // Step 1
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [title, setTitle] = useState("");
  const [competition, setCompetition] = useState("");
  const [stage, setStage] = useState("");
  const [scheduledKickoff, setScheduledKickoff] = useState("");
  const [venue, setVenue] = useState("");

  // Step 2 — optional
  const [selectedOfficials, setSelectedOfficials] = useState([]);
  const [selectedAnalysts, setSelectedAnalysts] = useState([]);

  // Step 3
  const [visibility, setVisibility] = useState("org_only");

  useEffect(() => {
    listTeams().then(({ data }) => setTeams(data.results || data)).catch(() => {});
    listMembers().then(({ data }) => setMembers(Array.isArray(data) ? data : [])).catch(() => {});
  }, []);

  const officials = useMemo(() => members.filter((m) => m.role_name === "referee"), [members]);
  const analysts = useMemo(() => members.filter((m) => m.role_name === "analyst"), [members]);

  const homeTeamObj = teams.find((t) => String(t.id) === String(homeTeam));
  const awayTeamObj = teams.find((t) => String(t.id) === String(awayTeam));
  const autoTitle = homeTeamObj && awayTeamObj
    ? `${homeTeamObj.short_name || homeTeamObj.name} vs ${awayTeamObj.short_name || awayTeamObj.name}`
    : "";
  const matchTitle = title || autoTitle;

  const canProceed1 = homeTeam && awayTeam && homeTeam !== awayTeam;

  const toggleList = (list, setList, id) =>
    setList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleCreate = async () => {
    setSaving(true);
    setError("");
    try {
      const payload = {
        title: matchTitle || "New Match",
        planned_source: "upload",
        visibility,
      };
      if (homeTeam) payload.home_team = Number(homeTeam);
      if (awayTeam) payload.away_team = Number(awayTeam);
      if (scheduledKickoff) payload.scheduled_kickoff = fromDateTimeLocalValue(scheduledKickoff);
      if (competition.trim()) payload.competition = competition.trim();
      if (stage.trim()) payload.stage = stage.trim();
      if (venue.trim()) payload.venue = venue.trim();
      if (selectedOfficials.length) payload.assign_officials = selectedOfficials;
      if (selectedAnalysts.length) payload.assign_analysts = selectedAnalysts;

      const { data } = await manualCreateMatch(payload);
      navigate(`/app/matches/${data.id}`);
    } catch (err) {
      const errData = err.response?.data;
      if (errData) {
        const msgs = Object.entries(errData).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`);
        setError(msgs.join(" | ") || "Failed to create match.");
      } else {
        setError("Failed to create match.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Create Match</h2>
        <button onClick={onClose} className="text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
          Cancel
        </button>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-1">
        {STEPS.map((s, i) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <div key={s.id} className="flex items-center">
              <div className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                active ? "bg-blue-600 text-white" : done ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-slate-100 text-slate-400 dark:bg-slate-700 dark:text-slate-500"
              }`}>
                {done ? <Check size={12} className="inline mr-1" /> : null}
                {s.label}
              </div>
              {i < STEPS.length - 1 && <ChevronRight size={14} className="mx-1 text-slate-300 dark:text-slate-600" />}
            </div>
          );
        })}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* ── Step 1: Match Details ── */}
      {step === 1 && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Match Details</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Set the core match information.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Users size={12} className="mr-1 inline" /> Home Team *
              </label>
              <select value={homeTeam} onChange={(e) => setHomeTeam(e.target.value)} className="app-input">
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={String(t.id) === String(awayTeam)}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Users size={12} className="mr-1 inline" /> Away Team *
              </label>
              <select value={awayTeam} onChange={(e) => setAwayTeam(e.target.value)} className="app-input">
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={String(t.id) === String(homeTeam)}>{t.name}</option>
                ))}
              </select>
            </div>
          </div>

          {autoTitle && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-2.5 dark:border-blue-800 dark:bg-blue-900/20">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Auto-generated Title</p>
              <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">{autoTitle}</p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <FileText size={12} className="mr-1 inline" /> Custom Title
            </label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={autoTitle || "e.g. India vs Nepal — Friendly"} className="app-input" />
            <p className="mt-1 text-[11px] text-slate-400">Leave blank to use the auto-generated title.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Trophy size={12} className="mr-1 inline" /> Competition
              </label>
              <input value={competition} onChange={(e) => setCompetition(e.target.value)} placeholder="e.g. Premier League" className="app-input" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">Round / Stage</label>
              <input value={stage} onChange={(e) => setStage(e.target.value)} placeholder="e.g. Semi Final" className="app-input" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Calendar size={12} className="mr-1 inline" /> Scheduled Kickoff
              </label>
              <input type="datetime-local" value={scheduledKickoff} onChange={(e) => setScheduledKickoff(e.target.value)} className="app-input" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <MapPin size={12} className="mr-1 inline" /> Venue
              </label>
              <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Dasharath Stadium" className="app-input" />
            </div>
          </div>
        </div>
      )}

      {/* ── Step 2: Assign Personnel (optional) ── */}
      {step === 2 && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Assign Personnel</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Optionally assign referees and analysts to this match. You can do this later too.
            </p>
          </div>

          {/* Referees */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <UserCheck size={12} className="mr-1 inline" /> Referees
              <span className="ml-2 text-[10px] font-normal normal-case text-slate-400">optional</span>
            </label>
            {officials.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">No referees in your organization yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {officials.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleList(selectedOfficials, setSelectedOfficials, m.user_id || m.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      selectedOfficials.includes(m.user_id || m.id)
                        ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-600"
                        : "border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {m.first_name || m.username}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Analysts */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <UserCheck size={12} className="mr-1 inline" /> Analysts
              <span className="ml-2 text-[10px] font-normal normal-case text-slate-400">optional</span>
            </label>
            {analysts.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">No analysts in your organization yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {analysts.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleList(selectedAnalysts, setSelectedAnalysts, m.user_id || m.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      selectedAnalysts.includes(m.user_id || m.id)
                        ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-600"
                        : "border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {m.first_name || m.username}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Step 3: Visibility ── */}
      {step === 3 && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Initial Visibility</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Who can see this match?</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              { value: "private", label: "Private", desc: "Only assigned personnel and admins.", icon: Lock, color: "slate" },
              { value: "org_only", label: "Organization Only", desc: "All members of your organization.", icon: Eye, color: "blue" },
              ...(isOrgAdmin ? [{ value: "public", label: "Public", desc: canUse("public_visibility") ? "Visible on the public site." : "Premium required", icon: Globe, color: "emerald", locked: !canUse("public_visibility") }] : []),
            ].map((opt) => {
              const active = visibility === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => opt.locked ? gate("Public Visibility") : setVisibility(opt.value)}
                  className={`flex items-start gap-3 rounded-xl border-2 p-4 text-left transition ${
                    active
                      ? `border-${opt.color}-500 bg-${opt.color}-50 dark:bg-${opt.color}-900/20 ring-2 ring-${opt.color}-500/20`
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-600"
                  }`}
                >
                  <opt.icon size={18} className={active ? `text-${opt.color}-600` : "text-slate-400"} />
                  <div>
                    <p className={`text-sm font-semibold ${active ? "text-slate-800 dark:text-white" : "text-slate-600 dark:text-slate-300"}`}>{opt.label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{opt.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Step 4: Review ── */}
      {step === 4 && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Review & Create</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-700 text-sm">
            <Row label="Title" value={matchTitle || "—"} />
            <Row label="Home Team" value={homeTeamObj?.name || "—"} />
            <Row label="Away Team" value={awayTeamObj?.name || "—"} />
            <Row label="Competition" value={competition || "—"} />
            <Row label="Stage" value={stage || "—"} />
            <Row label="Kickoff" value={scheduledKickoff ? new Date(scheduledKickoff).toLocaleString() : "Not set"} />
            <Row label="Venue" value={venue || "—"} />
            <Row label="Visibility" value={visibility === "public" ? "Public" : visibility === "org_only" ? "Organization Only" : "Private"} />
            <Row label="Referees" value={selectedOfficials.length ? `${selectedOfficials.length} assigned` : "None"} />
            <Row label="Analysts" value={selectedAnalysts.length ? `${selectedAnalysts.length} assigned` : "None"} />
            <Row label="Status" value={scheduledKickoff ? "Scheduled" : "Draft"} />
          </div>
        </div>
      )}

      {/* Footer nav */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => step === 1 ? onClose() : setStep(step - 1)}
          className="flex items-center gap-1 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          <ChevronLeft size={14} /> {step === 1 ? "Cancel" : "Back"}
        </button>
        {step < 4 ? (
          <button
            onClick={() => setStep(step + 1)}
            disabled={step === 1 && !canProceed1}
            className="flex items-center gap-1 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition disabled:opacity-40"
          >
            Next <ChevronRight size={14} />
          </button>
        ) : (
          <button
            onClick={handleCreate}
            disabled={saving}
            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Create Match
          </button>
        )}
      </div>
      <SubscriptionGateModal {...gateModal} />
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{value}</span>
    </div>
  );
}
