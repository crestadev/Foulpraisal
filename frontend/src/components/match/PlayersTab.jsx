import { useState, useEffect, useCallback, useRef } from "react";
import {
  Save,
  Check,
  Users,
  Loader2,
  Plus,
  ChevronDown,
  AlertTriangle,
  UserPlus,
  X,
  Search,
} from "lucide-react";
import {
  listTeams,
  createTeam,
  createRosterPlayer,
  getMatchAssignments,
  saveMatchAssignments,
} from "../../api/teams";
import { PlayerTable } from "../analytics";
import { SectionCard } from "../ui";

const COLOR_PRESETS = [
  "#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6", "#6366f1",
];

export default function PlayersTab({ match, analytics, teamNames, onMatchUpdate, readOnly = false }) {
  const [teams, setTeams] = useState([]);
  const [teamsLoading, setTeamsLoading] = useState(true);

  // Assignment state: which global team is assigned to slot 1 and slot 2
  const [slot1TeamId, setSlot1TeamId] = useState(null);
  const [slot2TeamId, setSlot2TeamId] = useState(null);

  // Player assignments: { trackId: rosterPlayerId }
  const [playerAssigns, setPlayerAssigns] = useState({});

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Create-team modal (triggered inline from dropdown)
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [createForSlot, setCreateForSlot] = useState(null); // 1 or 2

  const players = analytics?.players || [];
  const team1Players = players.filter((p) => p.team === 1);
  const team2Players = players.filter((p) => p.team === 2);

  // Load all global teams
  const loadTeams = useCallback(() => {
    listTeams()
      .then(({ data }) => setTeams(data))
      .catch(() => {})
      .finally(() => setTeamsLoading(false));
  }, []);

  useEffect(() => { loadTeams(); }, [loadTeams]);

  // Load existing assignments for this match
  useEffect(() => {
    getMatchAssignments(match.id)
      .then(({ data }) => {
        (data.teams || []).forEach((a) => {
          if (a.slot === 1) setSlot1TeamId(a.team);
          if (a.slot === 2) setSlot2TeamId(a.team);
        });
        const pMap = {};
        (data.players || []).forEach((a) => {
          pMap[a.track_id] = a.roster_player;
        });
        setPlayerAssigns(pMap);
      })
      .catch(() => {});
  }, [match.id]);

  const slot1Team = teams.find((t) => t.id === slot1TeamId) || null;
  const slot2Team = teams.find((t) => t.id === slot2TeamId) || null;

  // Derive display team names from assignment (or fallback to legacy)
  const assignedTeamNames = {
    team_1: slot1Team?.name || teamNames.team_1,
    team_2: slot2Team?.name || teamNames.team_2,
  };

  // Count how many tracked players have been assigned
  const assignedCount = Object.values(playerAssigns).filter(Boolean).length;
  const totalPlayers = players.length;

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const payload = { teams: [], players: [] };
      if (slot1TeamId) payload.teams.push({ slot: 1, team_id: slot1TeamId });
      if (slot2TeamId) payload.teams.push({ slot: 2, team_id: slot2TeamId });
      Object.entries(playerAssigns).forEach(([trackId, rpId]) => {
        if (rpId) payload.players.push({ track_id: trackId, roster_player_id: rpId });
      });
      await saveMatchAssignments(match.id, payload);

      // Trigger parent refresh so team names propagate everywhere
      if (slot1Team || slot2Team) {
        await onMatchUpdate({
          team_1_name: slot1Team?.name || match.team_1_name || "",
          team_2_name: slot2Team?.name || match.team_2_name || "",
        });
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setError("Failed to save assignments.");
    }
    setSaving(false);
  };

  const openCreateTeam = (slot) => {
    setCreateForSlot(slot);
    setShowCreateTeam(true);
  };

  const handleTeamCreated = (newTeam) => {
    setTeams((prev) => [...prev, newTeam].sort((a, b) => a.name.localeCompare(b.name)));
    if (createForSlot === 1) setSlot1TeamId(newTeam.id);
    if (createForSlot === 2) setSlot2TeamId(newTeam.id);
    setShowCreateTeam(false);
    setCreateForSlot(null);
  };

  // Handle adding a new player to a team roster inline
  const handleRosterPlayerAdded = (teamId, newPlayer) => {
    setTeams((prev) =>
      prev.map((t) =>
        t.id === teamId
          ? { ...t, roster_players: [...(t.roster_players || []), newPlayer], player_count: (t.player_count || 0) + 1 }
          : t
      )
    );
  };

  return (
    <>
      {/* Section A: Team Assignment */}
      <SectionCard
        title="Team Assignment"
        subtitle="Map detected teams to your global team database"
        action={
          !readOnly && (
          <div className="flex items-center gap-3">
            {(slot1TeamId || slot2TeamId) && (
              <span className="text-xs text-slate-400">
                {assignedCount}/{totalPlayers} players assigned
              </span>
            )}
            <button
              onClick={handleSave}
              disabled={saving}
              className="btn-primary px-3 py-1.5 text-xs"
            >
              {saved ? <Check size={14} /> : saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {saving ? "Saving…" : saved ? "Saved!" : "Save All"}
            </button>
          </div>
          )
        }
      >
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            <AlertTriangle size={14} /> {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <TeamSlotSelector
            label="Detected Team 1"
            dotColor="bg-blue-500"
            teams={teams}
            loading={teamsLoading}
            selectedId={slot1TeamId}
            onChange={setSlot1TeamId}
            onCreateNew={() => openCreateTeam(1)}
          />
          <TeamSlotSelector
            label="Detected Team 2"
            dotColor="bg-red-500"
            teams={teams}
            loading={teamsLoading}
            selectedId={slot2TeamId}
            onChange={setSlot2TeamId}
            onCreateNew={() => openCreateTeam(2)}
          />
        </div>
      </SectionCard>

      {/* Section B: Player Assignment */}
      {players.length > 0 && (slot1TeamId || slot2TeamId) && (
        <SectionCard
          title="Player Assignment"
          subtitle="Assign tracked players to roster players from the selected teams"
        >
          <div className="space-y-6">
            {slot1Team && team1Players.length > 0 && (
              <PlayerAssignmentGroup
                teamLabel={slot1Team.name}
                teamColor={slot1Team.color}
                teamId={slot1Team.id}
                roster={slot1Team.roster_players || []}
                trackedPlayers={team1Players}
                assigns={playerAssigns}
                onAssign={(trackId, rpId) => setPlayerAssigns((prev) => ({ ...prev, [trackId]: rpId }))}
                onNewRosterPlayer={handleRosterPlayerAdded}
              />
            )}
            {slot2Team && team2Players.length > 0 && (
              <PlayerAssignmentGroup
                teamLabel={slot2Team.name}
                teamColor={slot2Team.color}
                teamId={slot2Team.id}
                roster={slot2Team.roster_players || []}
                trackedPlayers={team2Players}
                assigns={playerAssigns}
                onAssign={(trackId, rpId) => setPlayerAssigns((prev) => ({ ...prev, [trackId]: rpId }))}
                onNewRosterPlayer={handleRosterPlayerAdded}
              />
            )}

            {/* Unassigned hint */}
            {assignedCount < totalPlayers && (
              <p className="text-xs text-amber-600 flex items-center gap-1">
                <AlertTriangle size={12} />
                {totalPlayers - assignedCount} player{totalPlayers - assignedCount !== 1 && "s"} not yet assigned
              </p>
            )}
          </div>
        </SectionCard>
      )}

      {/* Section C: Stats Tables */}
      {players.length > 0 && (
        <PlayerTable
          players={players}
          hasMovementData={analytics?.has_movement_data}
          teamNames={assignedTeamNames}
          playerLabels={buildPlayerLabels(playerAssigns, slot1Team, slot2Team)}
        />
      )}

      {/* Empty state */}
      {players.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-16 text-center shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
          <Users size={32} className="text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No tracked players available</p>
          <p className="text-xs text-slate-400 dark:text-slate-500">Run an analysis first to see player data.</p>
        </div>
      )}

      {/* Create Team modal (from dropdown) */}
      {showCreateTeam && (
        <InlineCreateTeamModal
          existingNames={teams.map((t) => t.name)}
          onSave={handleTeamCreated}
          onClose={() => { setShowCreateTeam(false); setCreateForSlot(null); }}
        />
      )}
    </>
  );
}

// Build a playerLabels map from assignments for the PlayerTable component
function buildPlayerLabels(assigns, team1, team2) {
  const labels = {};
  const allRoster = [
    ...(team1?.roster_players || []),
    ...(team2?.roster_players || []),
  ];
  const rosterMap = {};
  allRoster.forEach((rp) => { rosterMap[rp.id] = rp; });

  Object.entries(assigns).forEach(([trackId, rpId]) => {
    const rp = rosterMap[rpId];
    if (rp) {
      labels[trackId] = { name: rp.name, jersey_number: rp.jersey_number || "" };
    }
  });
  return labels;
}

// ── Team Slot Selector ──────────────────────────────────────────────

function TeamSlotSelector({ label, dotColor, teams, loading, selectedId, onChange, onCreateNew }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selected = teams.find((t) => t.id === selectedId);
  const filtered = search
    ? teams.filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
    : teams;

  return (
    <div ref={ref} className="relative">
      <label className="app-label flex items-center gap-1.5">
        <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotColor}`} />
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 px-3 py-2 text-left text-sm transition hover:border-blue-300 dark:hover:border-blue-700 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
      >
        {loading ? (
          <span className="text-slate-400 dark:text-slate-500">Loading teams…</span>
        ) : selected ? (
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: selected.color }} />
            <span className="font-medium text-slate-700 dark:text-slate-200">{selected.name}</span>
            {selected.player_count > 0 && (
              <span className="text-xs text-slate-400 dark:text-slate-500">({selected.player_count} players)</span>
            )}
          </span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">Select a team…</span>
        )}
        <ChevronDown size={16} className={`text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-1 shadow-lg max-h-64 overflow-y-auto">
          {/* Search */}
          {teams.length > 3 && (
            <div className="px-2 py-1.5">
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className="w-full rounded-md border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 py-1.5 pl-8 pr-3 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-300 dark:placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
                  placeholder="Search teams…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
          )}

          {/* Empty */}
          {teams.length === 0 && (
            <p className="px-3 py-3 text-xs text-slate-400 dark:text-slate-500 text-center">No teams created yet</p>
          )}

          {/* Unassign */}
          {selectedId && (
            <button
              onClick={() => { onChange(null); setOpen(false); setSearch(""); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <X size={14} /> Clear assignment
            </button>
          )}

          {/* Team options */}
          {filtered.map((t) => (
            <button
              key={t.id}
              onClick={() => { onChange(t.id); setOpen(false); setSearch(""); }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700 ${
                t.id === selectedId ? "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200"
              }`}
            >
              <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
              <span className="flex-1 text-left">{t.name}</span>
              {t.player_count > 0 && <span className="text-xs text-slate-400">{t.player_count}p</span>}
            </button>
          ))}

          {/* Create new */}
          <div className="border-t border-slate-100 mt-1 pt-1">
            <button
              onClick={() => { setOpen(false); setSearch(""); onCreateNew(); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30"
            >
              <Plus size={14} /> Create new team
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Player Assignment Group ─────────────────────────────────────────

function PlayerAssignmentGroup({
  teamLabel,
  teamColor,
  teamId,
  roster,
  trackedPlayers,
  assigns,
  onAssign,
  onNewRosterPlayer,
}) {
  return (
    <div>
      <div
        className="flex items-center gap-2 rounded-lg px-3 py-2 mb-3"
        style={{ backgroundColor: teamColor + "14" }}
      >
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: teamColor }} />
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{teamLabel}</span>
        <span className="text-xs text-slate-400 dark:text-slate-500">
          ({trackedPlayers.length} tracked player{trackedPlayers.length !== 1 && "s"})
        </span>
      </div>

      {roster.length === 0 && (
        <p className="mb-3 text-xs text-slate-400 dark:text-slate-500 italic pl-3">
          No players in this team&apos;s roster yet. Add players from the Teams page or use the &quot;+ Add to roster&quot; option below.
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {trackedPlayers.map((p) => (
          <PlayerAssignmentCard
            key={p.id}
            trackId={p.id}
            teamId={teamId}
            teamColor={teamColor}
            roster={roster}
            assignedRpId={assigns[p.id] || null}
            onAssign={(rpId) => onAssign(p.id, rpId)}
            onNewRosterPlayer={onNewRosterPlayer}
          />
        ))}
      </div>
    </div>
  );
}

// ── Single Player Assignment Card ───────────────────────────────────

function PlayerAssignmentCard({ trackId, teamId, teamColor, roster, assignedRpId, onAssign, onNewRosterPlayer }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [showAddNew, setShowAddNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newJersey, setNewJersey] = useState("");
  const [adding, setAdding] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setShowAddNew(false); } };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const assigned = roster.find((r) => r.id === assignedRpId);
  const filtered = search
    ? roster.filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))
    : roster;

  const handleAddNew = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const { data } = await createRosterPlayer(teamId, {
        name: newName.trim(),
        jersey_number: newJersey.trim(),
      });
      onNewRosterPlayer(teamId, data);
      onAssign(data.id);
      setNewName("");
      setNewJersey("");
      setShowAddNew(false);
      setOpen(false);
    } catch { /* */ }
    setAdding(false);
  };

  return (
    <div ref={ref} className="relative flex items-center gap-2 rounded-lg border border-slate-150 dark:border-slate-600/60 bg-slate-50/50 dark:bg-slate-800/50 px-3 py-2 transition hover:border-blue-300 dark:hover:border-blue-700">
      <span
        className="shrink-0 w-8 text-center text-xs font-bold rounded px-1 py-0.5"
        style={{ color: teamColor, backgroundColor: teamColor + "18" }}
      >
        #{trackId}
      </span>

      <button
        type="button"
        onClick={() => { setOpen(!open); setShowAddNew(false); }}
        className="flex-1 flex items-center justify-between rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1 text-sm hover:border-slate-300 dark:hover:border-blue-700 min-w-0"
      >
        {assigned ? (
          <span className="truncate text-slate-700 dark:text-slate-200">
            {assigned.jersey_number && <span className="font-semibold">#{assigned.jersey_number} </span>}
            {assigned.name}
          </span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">Select player…</span>
        )}
        <ChevronDown size={14} className="text-slate-400 shrink-0 ml-1" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-1 shadow-lg max-h-52 overflow-y-auto">
          {roster.length > 4 && (
            <div className="px-2 py-1">
              <input
                className="w-full rounded border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-300 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
                placeholder="Search roster…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
            </div>
          )}

          {assignedRpId && (
            <button
              onClick={() => { onAssign(null); setOpen(false); setSearch(""); }}
              className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <X size={12} /> Clear
            </button>
          )}

          {filtered.map((rp) => (
            <button
              key={rp.id}
              onClick={() => { onAssign(rp.id); setOpen(false); setSearch(""); }}
              className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-700 ${
                rp.id === assignedRpId ? "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium" : "text-slate-700 dark:text-slate-200"
              }`}
            >
              {rp.jersey_number && <span className="font-semibold text-slate-500">#{rp.jersey_number}</span>}
              <span>{rp.name}</span>
            </button>
          ))}

          {filtered.length === 0 && roster.length > 0 && (
            <p className="px-2.5 py-2 text-xs text-slate-400">No match</p>
          )}

          {/* Add new to roster inline */}
          <div className="border-t border-slate-100 mt-0.5 pt-0.5">
            {showAddNew ? (
              <div className="px-2.5 py-2 space-y-1.5">
                <input
                  className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs placeholder:text-slate-300 focus:border-blue-400 focus:outline-none"
                  placeholder="Player name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
                <div className="flex gap-1.5">
                  <input
                    className="w-16 rounded border border-slate-200 bg-white px-2 py-1 text-center text-xs placeholder:text-slate-300 focus:border-blue-400 focus:outline-none"
                    placeholder="#"
                    value={newJersey}
                    onChange={(e) => setNewJersey(e.target.value)}
                  />
                  <button
                    onClick={handleAddNew}
                    disabled={adding || !newName.trim()}
                    className="flex-1 rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {adding ? "Adding…" : "Add & Select"}
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowAddNew(true)}
                className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30"
              >
                <UserPlus size={12} /> Add to roster
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Inline Create Team Modal ────────────────────────────────────────

function InlineCreateTeamModal({ existingNames, onSave, onClose }) {
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [color, setColor] = useState(COLOR_PRESETS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const backdropRef = useRef(null);

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  const duplicate = existingNames.some(
    (n) => n.toLowerCase().trim() === name.toLowerCase().trim()
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await createTeam({ name: name.trim(), short_name: shortName.trim(), color });
      onSave(data);
    } catch (err) {
      setError(err.response?.data?.name?.[0] || "Failed to create team.");
      setSaving(false);
    }
  };

  return (
    <div
      ref={backdropRef}
      onClick={(e) => e.target === backdropRef.current && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-6 shadow-xl">
        <h2 className="mb-4 text-lg font-semibold text-slate-800 dark:text-slate-100">Create Team</h2>
        <div className="space-y-4">
          <div>
            <label className="app-label">Team Name *</label>
            <input className="app-input" placeholder="e.g. Nepal" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            {duplicate && (
              <p className="mt-1 flex items-center gap-1 text-xs text-amber-600">
                <AlertTriangle size={12} /> A team named &ldquo;{name.trim()}&rdquo; already exists.
              </p>
            )}
          </div>
          <div>
            <label className="app-label">Short Name</label>
            <input className="app-input" placeholder="e.g. NEP" value={shortName} onChange={(e) => setShortName(e.target.value)} />
          </div>
          <div>
            <label className="app-label">Team Colour</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full border-2 transition ${color === c ? "border-slate-800 scale-110" : "border-transparent"}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={saving || !name.trim()} className="btn-primary">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
