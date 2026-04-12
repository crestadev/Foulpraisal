/**
 * CreateFixture — 5-step fixture creation wizard for Competition Managers.
 *
 * Steps:
 *   1. Fixture Basics (teams, competition, kickoff, venue)
 *   2. Match Type (upload / live)
 *   3. Required Assignment (live→official mandatory, upload→analyst mandatory)
 *   4. Initial Visibility (private / org_only — no public)
 *   5. Review & Create
 */
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar, Trophy, MapPin, Users, FileText,
  ChevronRight, ChevronLeft, Check, AlertCircle, UserCheck,
  Loader2, Shield, BarChart3, Video, Upload, Eye, Lock, Globe,
} from "lucide-react";
import { manualCreateMatch } from "../api/matches";
import { listTeams } from "../api/teams";
import { listMembers } from "../api/organization";
import { PageContainer } from "../components/ui";
import useAccess from "../hooks/useAccess";
import { fromDateTimeLocalValue } from "../utils/format";

const STEPS = [
  { id: 1, label: "Fixture Basics", icon: Trophy },
  { id: 2, label: "Match Type", icon: Video },
  { id: 3, label: "Assign Personnel", icon: UserCheck },
  { id: 4, label: "Visibility", icon: Eye },
  { id: 5, label: "Review & Create", icon: Check },
];

export default function CreateFixture() {
  const navigate = useNavigate();
  const { roleName } = useAccess();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState([]);
  const [members, setMembers] = useState([]);

  // Step 1 — Fixture Basics
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [title, setTitle] = useState("");
  const [competition, setCompetition] = useState("");
  const [stage, setStage] = useState("");
  const [scheduledKickoff, setScheduledKickoff] = useState("");
  const [venue, setVenue] = useState("");

  // Step 2 — Match Type
  const [matchType, setMatchType] = useState(""); // "live" | "upload"

  // Step 3 — Assign Personnel
  const [selectedOfficials, setSelectedOfficials] = useState([]);
  const [selectedAnalysts, setSelectedAnalysts] = useState([]);
  const [notes, setNotes] = useState("");

  // Step 4 — Initial Visibility
  const [visibility, setVisibility] = useState("org_only"); // "private" | "org_only"

  // Load teams & members
  useEffect(() => {
    listTeams().then(({ data }) => setTeams(data.results || data)).catch(() => {});
    listMembers().then(({ data }) => setMembers(Array.isArray(data) ? data : [])).catch(() => {});
  }, []);

  const officials = members.filter((m) => m.role_name === "referee");
  const analysts = members.filter((m) => m.role_name === "analyst");

  const homeTeamObj = teams.find((t) => String(t.id) === String(homeTeam));
  const awayTeamObj = teams.find((t) => String(t.id) === String(awayTeam));

  const canProceedStep1 = homeTeam && awayTeam && homeTeam !== awayTeam;
  const canProceedStep2 = matchType === "live" || matchType === "upload";
  const canProceedStep3 =
    (matchType === "live" && selectedOfficials.length > 0) ||
    (matchType === "upload" && selectedAnalysts.length > 0);

  const autoTitle = homeTeamObj && awayTeamObj
    ? `${homeTeamObj.short_name || homeTeamObj.name} vs ${awayTeamObj.short_name || awayTeamObj.name}`
    : "";
  const matchTitle = title || autoTitle;

  const toggleSelection = (list, setList, id) => {
    setList((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const handleCreate = async () => {
    setSaving(true);
    setError("");
    try {
      const payload = {
        title: matchTitle || "New Fixture",
        planned_source: matchType,
        visibility,
      };
      if (homeTeam) payload.home_team = Number(homeTeam);
      if (awayTeam) payload.away_team = Number(awayTeam);
      if (scheduledKickoff) payload.scheduled_kickoff = fromDateTimeLocalValue(scheduledKickoff);
      if (competition.trim()) payload.competition = competition.trim();
      if (stage.trim()) payload.stage = stage.trim();
      if (venue.trim()) payload.venue = venue.trim();
      if (notes.trim()) payload.notes = notes.trim();
      if (selectedOfficials.length) payload.assign_officials = selectedOfficials;
      if (selectedAnalysts.length) payload.assign_analysts = selectedAnalysts;

      const { data } = await manualCreateMatch(payload);
      navigate('/app/matches');
    } catch (err) {
      const errData = err.response?.data;
      if (errData) {
        const messages = [];
        for (const [key, val] of Object.entries(errData)) {
          const msg = Array.isArray(val) ? val.join(", ") : val;
          messages.push(`${key}: ${msg}`);
        }
        setError(messages.join(" | ") || "Failed to create fixture.");
      } else {
        setError("Failed to create fixture.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer>
      <div className="mx-auto max-w-3xl">
        {/* Page header */}
        <h1 className="mb-6 text-xl font-bold text-slate-800 dark:text-slate-100">Create Fixture</h1>
        {/* Stepper */}
        <div className="mb-8 flex items-center justify-between">
          {STEPS.map((s, i) => {
            const StepIcon = s.icon;
            const isActive = step === s.id;
            const isDone = step > s.id;
            return (
              <div key={s.id} className="flex items-center">
                <div className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  isActive ? "bg-blue-600 text-white" : isDone ? "bg-emerald-600/20 text-emerald-400" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                }`}>
                  {isDone ? <Check size={14} /> : <StepIcon size={14} />}
                  <span className="hidden sm:inline">{s.label}</span>
                </div>
                {i < STEPS.length - 1 && (
                  <ChevronRight size={16} className="mx-2 text-slate-400" />
                )}
              </div>
            );
          })}
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {/* Step 1: Fixture Basics */}
        {step === 1 && (
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Fixture Basics</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Set the core fixture details — teams, competition, and schedule.
              </p>
            </div>

            {/* Teams */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  <Users size={12} className="mr-1 inline" /> Home Team *
                </label>
                <select value={homeTeam} onChange={(e) => setHomeTeam(e.target.value)} className="app-input">
                  <option value="">Select team…</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id} disabled={String(t.id) === String(awayTeam)}>
                      {t.name}
                    </option>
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
                    <option key={t.id} value={t.id} disabled={String(t.id) === String(homeTeam)}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Auto-generated title preview */}
            {autoTitle && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-2.5 dark:border-blue-800 dark:bg-blue-900/20">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Auto-generated Title</p>
                <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">{autoTitle}</p>
              </div>
            )}

            {/* Match Title */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <FileText size={12} className="mr-1 inline" /> Match Title
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={autoTitle || "e.g. India vs Nepal — Friendly"}
                className="app-input"
              />
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                Leave blank to use the auto-generated title from team names.
              </p>
            </div>

            {/* Competition & Stage */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  <Trophy size={12} className="mr-1 inline" /> Competition
                </label>
                <input
                  value={competition}
                  onChange={(e) => setCompetition(e.target.value)}
                  placeholder="e.g. Premier League"
                  className="app-input"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Round / Stage
                </label>
                <input
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  placeholder="e.g. Semi Final, Week 12"
                  className="app-input"
                />
              </div>
            </div>

            {/* Kickoff & Venue */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  <Calendar size={12} className="mr-1 inline" /> Scheduled Kickoff
                </label>
                <input
                  type="datetime-local"
                  value={scheduledKickoff}
                  onChange={(e) => setScheduledKickoff(e.target.value)}
                  className="app-input"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  <MapPin size={12} className="mr-1 inline" /> Venue
                </label>
                <input
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="e.g. Dasharath Stadium"
                  className="app-input"
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Match Type */}
        {step === 2 && (
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Match Type</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                How will this fixture be captured? This determines required personnel.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Live option */}
              <button
                type="button"
                onClick={() => {
                  setMatchType("live");
                  // Reset the opposing mandatory field when switching type
                  setSelectedAnalysts([]);
                }}
                className={`flex flex-col items-center gap-3 rounded-xl border-2 p-6 text-center transition ${
                  matchType === "live"
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-500/20 dark:bg-blue-900/20 dark:border-blue-400"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                }`}
              >
                <div className={`flex h-14 w-14 items-center justify-center rounded-full ${
                  matchType === "live" ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                }`}>
                  <Video size={24} />
                </div>
                <div>
                  <p className={`text-sm font-bold ${matchType === "live" ? "text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200"}`}>
                    Prepare Live Session
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Referee streams the match live. Requires an assigned referee.
                  </p>
                </div>
              </button>

              {/* Upload option */}
              <button
                type="button"
                onClick={() => {
                  setMatchType("upload");
                  // Reset the opposing mandatory field when switching type
                  setSelectedOfficials([]);
                }}
                className={`flex flex-col items-center gap-3 rounded-xl border-2 p-6 text-center transition ${
                  matchType === "upload"
                    ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20 dark:bg-emerald-900/20 dark:border-emerald-400"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                }`}
              >
                <div className={`flex h-14 w-14 items-center justify-center rounded-full ${
                  matchType === "upload" ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                }`}>
                  <Upload size={24} />
                </div>
                <div>
                  <p className={`text-sm font-bold ${matchType === "upload" ? "text-emerald-700 dark:text-emerald-300" : "text-slate-700 dark:text-slate-200"}`}>
                    Attach Video Later
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Analyst uploads recorded footage for analysis. Requires an assigned analyst.
                  </p>
                </div>
              </button>
            </div>

            {matchType && (
              <div className={`rounded-lg border px-4 py-3 text-sm ${
                matchType === "live"
                  ? "border-blue-200 bg-blue-50/60 text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-300"
                  : "border-emerald-200 bg-emerald-50/60 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300"
              }`}>
                {matchType === "live"
                  ? "You must assign at least one referee in the next step."
                  : "You must assign at least one analyst in the next step."}
              </div>
            )}
          </div>
        )}

        {/* Step 3: Assign Personnel */}
        {step === 3 && (
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Assign Personnel</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {matchType === "live"
                  ? "Select at least one referee for this live fixture. Optionally assign analysts too."
                  : "Select at least one analyst for this upload fixture. Optionally assign officials too."}
              </p>
            </div>

            {/* Referees — mandatory for live, optional for upload */}
            <div>
              <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Shield size={12} /> Referees
                {matchType === "live" && (
                  <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/40 dark:text-red-400">
                    REQUIRED
                  </span>
                )}
              </label>
              {officials.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 dark:border-slate-600 dark:text-slate-400">
                  No referees in your organisation yet. Invite them from the Members page.
                </p>
              ) : (
                <div className="space-y-2">
                  {officials.map((m) => {
                    const selected = selectedOfficials.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleSelection(selectedOfficials, setSelectedOfficials, m.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                          selected
                            ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500/30 dark:bg-blue-900/20 dark:border-blue-400"
                            : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                        }`}
                      >
                        <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                          selected ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                        }`}>
                          {selected ? <Check size={14} /> : (m.first_name?.[0] || m.username?.[0] || "?").toUpperCase()}
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            {m.first_name && m.last_name ? `${m.first_name} ${m.last_name}` : m.username}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{m.email}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {matchType === "live" && selectedOfficials.length === 0 && (
                <p className="mt-2 text-xs font-medium text-red-500 dark:text-red-400">
                  At least one referee is required for live fixtures.
                </p>
              )}
            </div>

            {/* Analysts — mandatory for upload, optional for live */}
            <div>
              <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <BarChart3 size={12} /> Analysts
                {matchType === "upload" && (
                  <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-900/40 dark:text-red-400">
                    REQUIRED
                  </span>
                )}
              </label>
              {analysts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 dark:border-slate-600 dark:text-slate-400">
                  No analysts in your organisation yet. Invite them from the Members page.
                </p>
              ) : (
                <div className="space-y-2">
                  {analysts.map((m) => {
                    const selected = selectedAnalysts.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleSelection(selectedAnalysts, setSelectedAnalysts, m.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                          selected
                            ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-900/20 dark:border-emerald-400"
                            : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                        }`}
                      >
                        <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                          selected ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                        }`}>
                          {selected ? <Check size={14} /> : (m.first_name?.[0] || m.username?.[0] || "?").toUpperCase()}
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            {m.first_name && m.last_name ? `${m.first_name} ${m.last_name}` : m.username}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{m.email}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {matchType === "upload" && selectedAnalysts.length === 0 && (
                <p className="mt-2 text-xs font-medium text-red-500 dark:text-red-400">
                  At least one analyst is required for upload fixtures.
                </p>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <FileText size={12} className="mr-1 inline" /> Internal Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Any operational notes or special instructions…"
                className="app-input"
              />
            </div>
          </div>
        )}

        {/* Step 4: Initial Visibility */}
        {step === 4 && (
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Initial Visibility</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Who can see this fixture? Choose the appropriate visibility level.
              </p>
            </div>

            <div className="space-y-3">
              {/* Private */}
              <button
                type="button"
                onClick={() => setVisibility("private")}
                className={`flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition ${
                  visibility === "private"
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-500/20 dark:bg-blue-900/20 dark:border-blue-400"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                }`}
              >
                <div className={`flex h-10 w-10 items-center justify-center rounded-full ${
                  visibility === "private" ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                }`}>
                  <Lock size={18} />
                </div>
                <div className="flex-1">
                  <p className={`text-sm font-bold ${visibility === "private" ? "text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200"}`}>
                    Private
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Only assigned personnel and admins can see this fixture.
                  </p>
                </div>
              </button>

              {/* Org Only */}
              <button
                type="button"
                onClick={() => setVisibility("org_only")}
                className={`flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition ${
                  visibility === "org_only"
                    ? "border-amber-500 bg-amber-50 ring-2 ring-amber-500/20 dark:bg-amber-900/20 dark:border-amber-400"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                }`}
              >
                <div className={`flex h-10 w-10 items-center justify-center rounded-full ${
                  visibility === "org_only" ? "bg-amber-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                }`}>
                  <Users size={18} />
                </div>
                <div className="flex-1">
                  <p className={`text-sm font-bold ${visibility === "org_only" ? "text-amber-700 dark:text-amber-300" : "text-slate-700 dark:text-slate-200"}`}>
                    Organisation Only
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    All members in your organisation can view this fixture.
                  </p>
                </div>
              </button>

              {/* Note: Public visibility is managed by Org Admin via publication requests */}

              {/* Public — org_admin only */}
              {roleName === "org_admin" && (
                <button
                  type="button"
                  onClick={() => setVisibility("public")}
                  className={`flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left transition ${
                    visibility === "public"
                      ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20 dark:bg-emerald-900/20 dark:border-emerald-400"
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-600 dark:hover:border-slate-500"
                  }`}
                >
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full ${
                    visibility === "public" ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                  }`}>
                    <Globe size={18} />
                  </div>
                  <div className="flex-1">
                    <p className={`text-sm font-bold ${visibility === "public" ? "text-emerald-700 dark:text-emerald-300" : "text-slate-700 dark:text-slate-200"}`}>
                      Public
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Visible on the public site.
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Step 5: Review & Create */}
        {step === 5 && (
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Review & Create</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Confirm fixture details before creating.
              </p>
            </div>

            <div className="space-y-3">
              <ReviewRow label="Home Team" value={homeTeamObj?.name || "—"} />
              <ReviewRow label="Away Team" value={awayTeamObj?.name || "—"} />
              <ReviewRow label="Fixture Title" value={matchTitle || "—"} highlight />
              <ReviewRow label="Competition" value={competition || "—"} />
              <ReviewRow label="Stage" value={stage || "—"} />
              <ReviewRow label="Kickoff" value={scheduledKickoff ? new Date(scheduledKickoff).toLocaleString() : "Not scheduled"} />
              <ReviewRow label="Venue" value={venue || "—"} />
              <ReviewRow
                label="Match Type"
                value={matchType === "live" ? "Prepare Live Session" : "Attach Video Later"}
                highlight
              />
              <ReviewRow
                label="Officials"
                value={selectedOfficials.length > 0
                  ? officials.filter((m) => selectedOfficials.includes(m.id)).map((m) => m.first_name || m.username).join(", ")
                  : "None assigned"}
              />
              <ReviewRow
                label="Analysts"
                value={selectedAnalysts.length > 0
                  ? analysts.filter((m) => selectedAnalysts.includes(m.id)).map((m) => m.first_name || m.username).join(", ")
                  : "None assigned"}
              />
              <ReviewRow
                label="Visibility"
                value={visibility === "public" ? "Public" : visibility === "org_only" ? "Organisation Only" : "Private"}
              />
              <ReviewRow label="Initial State" value={scheduledKickoff ? "Scheduled" : "Draft"} />
              {notes && <ReviewRow label="Notes" value={notes} />}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-600 dark:bg-slate-700/50">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                The fixture will be created as <strong>{scheduledKickoff ? "Scheduled" : "Draft"}</strong> with
                {" "}<strong>{visibility === "public" ? "Public" : visibility === "org_only" ? "Organisation Only" : "Private"}</strong> visibility.
                Assigned personnel will see it immediately in their dashboard.
              </p>
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => step === 1 ? navigate(-1) : setStep(step - 1)}
            className="flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition"
          >
            <ChevronLeft size={16} />
            {step === 1 ? "Cancel" : "Back"}
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              disabled={
                (step === 1 && !canProceedStep1) ||
                (step === 2 && !canProceedStep2) ||
                (step === 3 && !canProceedStep3)
              }
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Continue <ChevronRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCreate}
              disabled={saving}
              className="flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              {saving ? "Creating…" : "Create Fixture"}
            </button>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

function ReviewRow({ label, value, highlight }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-100 bg-slate-50/50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800/50">
      <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`text-sm text-right ${highlight ? "font-bold text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200"}`}>
        {value}
      </span>
    </div>
  );
}
