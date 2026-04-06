/**
 * CreateLiveWizard — inline multi-step wizard for creating a live session.
 * Steps: 1) Session Details  2) Visibility  3) Review & Create
 * After creation, navigates to `/app/live-mode/session/:id`.
 */
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronLeft, ChevronRight, Check, AlertCircle, Loader2,
  Users, Trophy, MapPin, Calendar, FileText, Lock, Eye, Globe, Radio,
} from "lucide-react";
import { listTeams } from "../../api/teams";
import * as liveApi from "../../api/live";
import useAccess from "../../hooks/useAccess";

const STEPS = [
  { id: 1, label: "Session Details" },
  { id: 2, label: "Visibility" },
  { id: 3, label: "Review" },
];

export default function CreateLiveWizard({ onClose }) {
  const navigate = useNavigate();
  const { roleName } = useAccess();
  const isOrgAdmin = roleName === "org_admin";
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState([]);

  // Step 1
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [competition, setCompetition] = useState("");
  const [scheduledKickoff, setScheduledKickoff] = useState("");
  const [venue, setVenue] = useState("");

  // Step 2
  const [visibility, setVisibility] = useState("private");

  useEffect(() => {
    listTeams()
      .then(({ data }) => setTeams(data.results || data))
      .catch(() => {});
  }, []);

  const homeTeamObj = teams.find((t) => String(t.id) === String(homeTeam));
  const awayTeamObj = teams.find((t) => String(t.id) === String(awayTeam));
  const autoName = homeTeamObj && awayTeamObj
    ? `${homeTeamObj.short_name || homeTeamObj.name} vs ${awayTeamObj.short_name || awayTeamObj.name}`
    : "";
  const displayName = sessionName || autoName || "Live Session";

  const canProceed1 = homeTeam && awayTeam && homeTeam !== awayTeam;

  const handleCreate = async () => {
    setSaving(true);
    setError("");
    try {
      const { data: session } = await liveApi.createSession({
        name: displayName,
        visibility,
      });

      // optionally set up teams
      if (homeTeam && awayTeam) {
        try {
          await liveApi.setupTeams(session.id, {
            home_team_id: Number(homeTeam),
            away_team_id: Number(awayTeam),
          });
        } catch {
          // non-fatal — teams can be assigned later
        }
      }

      navigate(`/app/live-mode/session/${session.id}`);
    } catch (err) {
      const errData = err.response?.data;
      if (errData) {
        const msgs = Object.entries(errData).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`);
        setError(msgs.join(" | ") || "Failed to create session.");
      } else {
        setError("Failed to create session.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">New Live Session</h2>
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

      {/* ── Step 1: Session Details ── */}
      {step === 1 && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Session Details</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Set the teams and match information for your live session.</p>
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

          {autoName && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-2.5 dark:border-blue-800 dark:bg-blue-900/20">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Auto-generated Session Name</p>
              <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">{autoName}</p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <FileText size={12} className="mr-1 inline" /> Custom Name
            </label>
            <input value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder={autoName || "e.g. India vs Nepal — Friendly"} className="app-input" />
            <p className="mt-1 text-[11px] text-slate-400">Leave blank to use the auto-generated name.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Trophy size={12} className="mr-1 inline" /> Competition
              </label>
              <input value={competition} onChange={(e) => setCompetition(e.target.value)} placeholder="e.g. Premier League" className="app-input" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Calendar size={12} className="mr-1 inline" /> Scheduled Kickoff
              </label>
              <input type="datetime-local" value={scheduledKickoff} onChange={(e) => setScheduledKickoff(e.target.value)} className="app-input" />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <MapPin size={12} className="mr-1 inline" /> Venue
            </label>
            <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Dasharath Stadium" className="app-input" />
          </div>
        </div>
      )}

      {/* ── Step 2: Visibility ── */}
      {step === 2 && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Session Visibility</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Who can access this live session?</p>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {[
              { value: "private", label: "Private", desc: "Only you and org admins.", icon: Lock },
              { value: "org_only", label: "Organization Only", desc: "All members of your organization.", icon: Eye },
              ...(isOrgAdmin ? [{ value: "public", label: "Public", desc: "Visible on the public site while live.", icon: Globe }] : []),
            ].map((opt) => {
              const active = visibility === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setVisibility(opt.value)}
                  className={`flex items-start gap-3 rounded-xl border-2 p-4 text-left transition ${
                    active
                      ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 ring-2 ring-blue-500/20"
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-600"
                  }`}
                >
                  <opt.icon size={18} className={active ? "text-blue-600 dark:text-blue-400" : "text-slate-400"} />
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

      {/* ── Step 3: Review ── */}
      {step === 3 && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-3 mb-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/30">
              <Radio size={20} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Ready to Go Live</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Review your session details and create.</p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-700 text-sm">
            <Row label="Session Name" value={displayName} />
            <Row label="Home Team" value={homeTeamObj?.name || "—"} />
            <Row label="Away Team" value={awayTeamObj?.name || "—"} />
            <Row label="Competition" value={competition || "—"} />
            <Row label="Kickoff" value={scheduledKickoff ? new Date(scheduledKickoff).toLocaleString() : "Not set"} />
            <Row label="Venue" value={venue || "—"} />
            <Row label="Visibility" value={visibility === "public" ? "Public" : visibility === "org_only" ? "Organization Only" : "Private"} />
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            After creation you'll be taken to the session control page to choose your source and start streaming.
          </p>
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
        {step < 3 ? (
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
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Radio size={14} />}
            Create Session
          </button>
        )}
      </div>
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
