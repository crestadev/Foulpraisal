/**
 * TeamSetupStep — pre-live team assignment gate.
 *
 * Layout (matching design):
 *   Header: "Set Up Teams" + subtitle
 *   Two side-by-side cards (HOME blue header, AWAY red header)
 *   Each card: avatar circle, team name, Select Existing / + New toggle, dropdown or create form
 *   VS badge centered between cards
 *   Footer: Back + Continue to Source button + validation hint
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Plus, ChevronDown, Upload, X, ArrowRight, Info, ArrowLeftRight, Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import * as liveApi from "../../api/live";
import * as teamsApi from "../../api/teams";
import { getMatch } from "../../api/matches";
import { getTeamInitials } from "../../utils/teamInitials";

/* ── Avatar Circle ───────────────────────────────────────────────────── */

function TeamAvatar({ team, previewUrl, color = "#3B82F6" }) {
  const url = previewUrl || team?.logo_url;
  if (url) {
    return (
      <img
        src={url}
        alt={team?.name || "Logo"}
        className="w-16 h-16 rounded-full object-cover border-2 border-white shadow"
      />
    );
  }
  const initials = team?.name ? getTeamInitials(team.name) : "??";
  return (
    <div
      className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-bold text-white shadow"
      style={{ backgroundColor: color }}
    >
      {initials}
    </div>
  );
}

/* ── Team Card ───────────────────────────────────────────────────────── */

function TeamCard({ side, team, onSave, existingTeams, saving, defaultTeamId }) {
  const isHome = side === "home";
  const headerColor = isHome ? "bg-blue-500" : "bg-red-500";
  const avatarColor = isHome ? "#3B82F6" : "#EF4444";

  const [tab, setTab] = useState("select"); // select | create
  const [selectedId, setSelectedId] = useState(team?.id || null);
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (team?.id) setSelectedId(team.id);
  }, [team]);

  // Auto-fill from linked match's team assignments (pre-select, not lock)
  const defaultAppliedRef = useRef(false);
  useEffect(() => {
    if (defaultAppliedRef.current || team?.id || selectedId) return;
    if (defaultTeamId && existingTeams.length > 0) {
      const found = existingTeams.find((t) => t.id === defaultTeamId);
      if (found) {
        defaultAppliedRef.current = true;
        setSelectedId(defaultTeamId);
        onSave({ team_id: defaultTeamId });
      }
    }
  }, [defaultTeamId, existingTeams, team, selectedId, onSave]);

  const selectedTeamObj = selectedId
    ? existingTeams.find((t) => t.id === selectedId) || team
    : null;

  const handleSelectExisting = (e) => {
    const id = Number(e.target.value);
    if (!id) { setSelectedId(null); onSave(null); return; }
    setSelectedId(id);
    setError(null);
    onSave({ team_id: id });
  };

  const handleCreateSubmit = () => {
    const trimmedName = name.trim();
    const trimmedShort = shortName.trim().toUpperCase();
    if (!trimmedName) { setError("Team name is required."); return; }
    if (trimmedShort.length < 2 || trimmedShort.length > 5) { setError("Short name must be 2–5 characters."); return; }
    if (!/^[A-Z]+$/.test(trimmedShort)) { setError("Short name must contain only letters."); return; }
    setError(null);
    onSave({ team_new: { name: trimmedName, short_name: trimmedShort }, logo_file: logoFile });
  };

  const handleLogoChange = (e) => {
    const file = e.target.files?.[0];
    if (file) { setLogoFile(file); setLogoPreview(URL.createObjectURL(file)); }
  };

  const clearLogo = () => {
    setLogoFile(null);
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(null);
  };

  const displayTeam = tab === "select" ? selectedTeamObj : (name.trim() ? { name, short_name: shortName } : null);
  const isReady = !!(tab === "select" ? selectedTeamObj : (name.trim() && shortName.trim()));
  const borderHighlight = isReady
    ? (isHome ? "border-blue-300 dark:border-blue-700 ring-1 ring-blue-200/50 dark:ring-blue-800/30" : "border-red-300 dark:border-red-700 ring-1 ring-red-200/50 dark:ring-red-800/30")
    : "border-slate-200 dark:border-slate-700";

  return (
    <div className={`rounded-2xl border ${borderHighlight} bg-white dark:bg-slate-800 shadow-sm overflow-hidden transition-all`}>
      {/* Colored header bar */}
      <div className={`${headerColor} px-4 py-3 flex items-center justify-center gap-2`}>
        <span className="text-sm font-bold text-white uppercase tracking-wider">
          {isHome ? "Home Team" : "Away Team"}
        </span>
        {isReady && <Check size={14} className="text-white/80" />}
      </div>

      {/* Card body */}
      <div className="flex flex-col items-center px-5 py-6">
        {/* Avatar */}
        <TeamAvatar team={displayTeam} previewUrl={logoPreview} color={avatarColor} />
        {/* Team name display */}
        <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200 text-center truncate max-w-full">
          {displayTeam?.name || <span className="text-slate-400 dark:text-slate-500 font-normal">No team selected</span>}
        </p>
        {displayTeam?.short_name && (
          <span className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
            isHome
              ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
              : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300"
          }`}>
            {displayTeam.short_name.toUpperCase()}
          </span>
        )}

        {/* Tab toggle: Select Existing / + New */}
        <div className="flex items-center gap-1 mt-5 bg-slate-100 dark:bg-slate-700/50 rounded-lg p-0.5">
          <button
            onClick={() => { setTab("select"); setError(null); }}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition ${
              tab === "select"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            }`}
          >
            Select Existing
          </button>
          <button
            onClick={() => { setTab("create"); setSelectedId(null); onSave(null); setError(null); }}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition ${
              tab === "create"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            }`}
          >
            + New
          </button>
        </div>

        {/* Content based on tab */}
        <div className="w-full mt-4">
          {tab === "select" && (
            <div className="relative">
              <select
                value={selectedId || ""}
                onChange={handleSelectExisting}
                className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 pl-3 pr-8 py-2.5 text-sm text-slate-700 dark:text-slate-300 focus:border-blue-500 focus:outline-none cursor-pointer"
              >
                <option value="">Choose a team...</option>
                {existingTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.short_name?.toUpperCase()})
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          )}

          {tab === "create" && (
            <div className="space-y-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Team name"
                maxLength={120}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value.toUpperCase().slice(0, 5))}
                  placeholder="Short (e.g. MUN)"
                  maxLength={5}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:border-blue-500 focus:outline-none font-mono uppercase text-center"
                />
                {/* Logo upload */}
                <div className="flex items-center gap-2">
                  {logoPreview ? (
                    <div className="relative">
                      <img src={logoPreview} alt="Preview" className="w-10 h-10 rounded-lg object-cover" />
                      <button
                        onClick={clearLogo}
                        className="absolute -top-1.5 -right-1.5 rounded-full bg-slate-600 dark:bg-slate-500 p-0.5 text-white hover:bg-red-600 transition"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-1 cursor-pointer rounded-lg border border-dashed border-slate-300 dark:border-slate-600 px-2.5 py-2.5 text-xs text-slate-400 hover:border-blue-400 hover:text-blue-500 transition">
                      <Upload size={12} />
                      Logo
                      <input type="file" accept="image/*" onChange={handleLogoChange} className="hidden" />
                    </label>
                  )}
                </div>
              </div>
              <button
                onClick={handleCreateSubmit}
                disabled={saving}
                className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition disabled:opacity-50"
              >
                {saving ? "Saving…" : "Confirm Team"}
              </button>
            </div>
          )}
        </div>

        {error && <p className="text-xs text-red-500 mt-2 text-center">{error}</p>}
      </div>
    </div>
  );
}

/* ── Main Component ──────────────────────────────────────────────────── */

export default function TeamSetupStep({ session, onTeamsReady }) {
  const navigate = useNavigate();
  const [existingTeams, setExistingTeams] = useState([]);
  const [homeData, setHomeData] = useState(null);
  const [awayData, setAwayData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [matchTeams, setMatchTeams] = useState({ home: null, away: null });

  const homeTeam = session?.home_team_detail;
  const awayTeam = session?.away_team_detail;
  const teamsAlreadySet = !!homeTeam && !!awayTeam;

  useEffect(() => {
    teamsApi.listTeams().then(({ data }) => setExistingTeams(data)).catch(() => {});
  }, []);

  // Auto-fill: if session is linked to a match with team assignments, pre-select them
  useEffect(() => {
    if (!session?.match || teamsAlreadySet) return;
    getMatch(session.match)
      .then(({ data: m }) => {
        const assignments = m.team_assignments || [];
        const home = assignments.find((a) => a.slot === 1);
        const away = assignments.find((a) => a.slot === 2);
        if (home || away) {
          setMatchTeams({
            home: home?.team || null,
            away: away?.team || null,
          });
        }
      })
      .catch(() => {});
  }, [session?.match, teamsAlreadySet]);

  useEffect(() => {
    if (teamsAlreadySet) onTeamsReady?.();
  }, [teamsAlreadySet, onTeamsReady]);

  const canProceed = !!(homeData || homeTeam) && !!(awayData || awayTeam);

  const handleConfirm = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      const body = {};
      if (homeData?.team_id) body.home_team_id = homeData.team_id;
      else if (homeData?.team_new) body.home_team_new = homeData.team_new;
      else if (homeTeam?.id) body.home_team_id = homeTeam.id;

      if (awayData?.team_id) body.away_team_id = awayData.team_id;
      else if (awayData?.team_new) body.away_team_new = awayData.team_new;
      else if (awayTeam?.id) body.away_team_id = awayTeam.id;

      const { data: updatedSession } = await liveApi.setupTeams(session.id, body);

      if (homeData?.logo_file && updatedSession.home_team) {
        try { await teamsApi.uploadTeamLogo(updatedSession.home_team, homeData.logo_file); } catch {}
      }
      if (awayData?.logo_file && updatedSession.away_team) {
        try { await teamsApi.uploadTeamLogo(updatedSession.away_team, awayData.logo_file); } catch {}
      }

      onTeamsReady?.(updatedSession);
    } catch (err) {
      setError(
        err.response?.data?.detail ||
        Object.values(err.response?.data || {}).flat().join(" ") ||
        "Failed to set up teams."
      );
    } finally {
      setSaving(false);
    }
  }, [session?.id, homeData, awayData, homeTeam, awayTeam, onTeamsReady]);

  if (teamsAlreadySet) return null;

  return (
    <div className="mx-auto max-w-3xl">
      {/* Header */}
      <div className="text-center mb-8">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          Set Up Teams
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Select or create the two teams for this live session
        </p>
        {(matchTeams.home || matchTeams.away) && (
          <p className="text-xs text-blue-500 dark:text-blue-400 mt-2">
            Teams pre-filled from linked match — you can change them if needed.
          </p>
        )}
      </div>

      {/* Team cards with VS badge */}
      <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-5 mb-4">
        <TeamCard
          side="home"
          team={homeTeam}
          existingTeams={existingTeams}
          onSave={setHomeData}
          saving={saving}
          defaultTeamId={matchTeams.home}
        />
        <TeamCard
          side="away"
          team={awayTeam}
          existingTeams={existingTeams}
          onSave={setAwayData}
          saving={saving}
          defaultTeamId={matchTeams.away}
        />

        {/* VS / Swap badge — centered between cards */}
        <div className="hidden sm:flex absolute left-1/2 top-[55%] -translate-x-1/2 -translate-y-1/2 z-10">
          <button
            type="button"
            onClick={() => { setHomeData(awayData); setAwayData(homeData); }}
            title="Swap home / away"
            className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-600 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-blue-500 dark:hover:text-blue-400 hover:border-blue-300 dark:hover:border-blue-500 shadow transition-colors"
          >
            <ArrowLeftRight size={15} />
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <p className="text-center text-sm text-red-500 mb-3">{error}</p>
      )}

      {/* Footer — Back + Continue */}
      <div className="flex items-center justify-between mt-6">
        <button
          onClick={() => navigate("/app/live-mode")}
          className="text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition"
        >
          Back
        </button>
        <button
          onClick={handleConfirm}
          disabled={!canProceed || saving}
          className="flex items-center gap-2 rounded-xl bg-blue-500 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-600 transition disabled:opacity-40 disabled:cursor-not-allowed shadow-lg"
        >
          {saving ? "Saving…" : "Continue to Source"}
          {!saving && <ArrowRight size={15} />}
        </button>
      </div>

      {/* Validation hint */}
      {!canProceed && (
        <p className="text-center text-xs text-slate-400 dark:text-slate-500 mt-4 flex items-center justify-center gap-1.5">
          <Info size={12} />
          Both Home and Away teams must be selected before proceeding.
        </p>
      )}
    </div>
  );
}
