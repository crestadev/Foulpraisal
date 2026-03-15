import { useEffect, useState, useCallback, useRef } from "react";
import {
  UsersRound,
  Plus,
  Pencil,
  Trash2,
  X,
  Check,
  Loader2,
  UserPlus,
  AlertTriangle,
  Search,
} from "lucide-react";
import {
  listTeams,
  createTeam,
  updateTeam,
  deleteTeam,
  createRosterPlayer,
  updateRosterPlayer,
  deleteRosterPlayer,
} from "../api/teams";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";

// ── Colour presets ──────────────────────────────────────────────────

const COLOR_PRESETS = [
  "#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6", "#6366f1",
  "#84cc16", "#e11d48",
];

// ── Page ────────────────────────────────────────────────────────────

export default function Teams() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(() => {
    listTeams()
      .then(({ data }) => setTeams(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreated = (team) => {
    setTeams((prev) => [...prev, team].sort((a, b) => a.name.localeCompare(b.name)));
    setShowCreate(false);
  };

  const handleUpdated = (team) => {
    setTeams((prev) => prev.map((t) => (t.id === team.id ? team : t)));
    setEditingTeam(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTeam(deleteTarget.id);
      setTeams((prev) => prev.filter((t) => t.id !== deleteTarget.id));
    } catch { /* already gone */ }
    setDeleting(false);
    setDeleteTarget(null);
  };

  const filtered = search
    ? teams.filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
    : teams;

  return (
    <>
      <Header title="Teams" />
      <PageContainer className="space-y-5">
        {/* Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Manage reusable teams and rosters. Assign them to matches after analysis.
          </p>
          <button onClick={() => setShowCreate(true)} className="btn-primary shrink-0">
            <Plus size={16} /> Create Team
          </button>
        </div>

        {/* Search */}
        {teams.length > 4 && (
          <div className="relative max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search teams…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="app-input pl-9"
            />
          </div>
        )}

        {/* Content */}
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        ) : teams.length === 0 ? (
          <EmptyTeams onCreate={() => setShowCreate(true)} />
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">No teams match &ldquo;{search}&rdquo;</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((t) => (
              <TeamCard
                key={t.id}
                team={t}
                onEdit={() => setEditingTeam(t)}
                onDelete={() => setDeleteTarget(t)}
              />
            ))}
          </div>
        )}
      </PageContainer>

      {/* Create modal */}
      {showCreate && (
        <TeamFormModal
          existingNames={teams.map((t) => t.name)}
          onSave={handleCreated}
          onClose={() => setShowCreate(false)}
        />
      )}

      {/* Edit modal */}
      {editingTeam && (
        <TeamEditModal
          team={editingTeam}
          existingNames={teams.filter((t) => t.id !== editingTeam.id).map((t) => t.name)}
          onSave={handleUpdated}
          onClose={() => setEditingTeam(null)}
        />
      )}

      {/* Delete confirm */}
      {deleteTarget && (
        <ConfirmModal
          title="Delete Team"
          message={`Delete "${deleteTarget.name}" and its roster? Match assignments using this team will also be removed.`}
          confirmLabel={deleting ? "Deleting…" : "Delete"}
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}

// ── Team Card ───────────────────────────────────────────────────────

function TeamCard({ team, onEdit, onDelete }) {
  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
      <div className="flex-1 p-5">
        <div className="mb-3 flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: team.color + "18" }}
          >
            <UsersRound size={20} style={{ color: team.color }} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-slate-800">{team.name}</h3>
            <p className="text-xs text-slate-400">
              {team.player_count} player{team.player_count !== 1 && "s"}
              {team.short_name && <span className="ml-1.5">&middot; {team.short_name}</span>}
            </p>
          </div>
          <span
            className="ml-auto h-4 w-4 shrink-0 rounded-full border border-slate-200"
            style={{ backgroundColor: team.color }}
            title={team.color}
          />
        </div>

        {/* Roster preview */}
        {team.roster_players && team.roster_players.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {team.roster_players.slice(0, 6).map((p) => (
              <span
                key={p.id}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
              >
                {p.jersey_number && <span className="font-semibold mr-0.5">#{p.jersey_number}</span>}
                {p.name}
              </span>
            ))}
            {team.roster_players.length > 6 && (
              <span className="rounded-full bg-slate-50 px-2 py-0.5 text-xs text-slate-400">
                +{team.roster_players.length - 6}
              </span>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">No players in roster</p>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-3">
        <button onClick={onEdit} className="btn-secondary px-3 py-1.5 text-xs">
          <Pencil size={13} /> Edit
        </button>
        <button
          onClick={onDelete}
          className="btn-secondary ml-auto border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}

// ── Empty state ─────────────────────────────────────────────────────

function EmptyTeams({ onCreate }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-200 bg-white py-20 text-center">
      <UsersRound size={40} className="text-slate-300" />
      <div>
        <p className="text-sm font-semibold text-slate-600">No teams yet</p>
        <p className="mt-1 text-xs text-slate-400 max-w-sm mx-auto">
          Create a team with a roster, then assign it to analyzed matches.
        </p>
      </div>
      <button onClick={onCreate} className="btn-primary">
        <Plus size={16} /> Create your first team
      </button>
    </div>
  );
}

// ── Create Team Modal ───────────────────────────────────────────────

function TeamFormModal({ existingNames, onSave, onClose }) {
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [color, setColor] = useState(COLOR_PRESETS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const duplicate = existingNames.some(
    (n) => n.toLowerCase().trim() === name.toLowerCase().trim()
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await createTeam({
        name: name.trim(),
        short_name: shortName.trim(),
        color,
      });
      onSave(data);
    } catch (err) {
      setError(err.response?.data?.name?.[0] || "Failed to create team.");
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 className="mb-4 text-lg font-semibold text-slate-800">Create Team</h2>

        <div className="space-y-4">
          <div>
            <label className="app-label">Team Name *</label>
            <input
              className="app-input"
              placeholder="e.g. Nepal"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
            {duplicate && (
              <p className="mt-1 flex items-center gap-1 text-xs text-amber-600">
                <AlertTriangle size={12} />
                A team named &ldquo;{name.trim()}&rdquo; already exists. Consider using the existing team.
              </p>
            )}
          </div>
          <div>
            <label className="app-label">Short Name</label>
            <input
              className="app-input"
              placeholder="e.g. NEP"
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
            />
          </div>
          <div>
            <label className="app-label">Team Colour</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full border-2 transition ${
                    color === c ? "border-slate-800 scale-110" : "border-transparent"
                  }`}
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
    </ModalBackdrop>
  );
}

// ── Edit Team + Roster Modal ────────────────────────────────────────

function TeamEditModal({ team, existingNames, onSave, onClose }) {
  const [name, setName] = useState(team.name);
  const [shortName, setShortName] = useState(team.short_name || "");
  const [color, setColor] = useState(team.color || COLOR_PRESETS[0]);
  const [roster, setRoster] = useState(team.roster_players || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // New player inline
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerJersey, setNewPlayerJersey] = useState("");
  const [addingPlayer, setAddingPlayer] = useState(false);

  const duplicate = existingNames.some(
    (n) => n.toLowerCase().trim() === name.toLowerCase().trim()
  );

  const handleSaveMeta = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await updateTeam(team.id, {
        name: name.trim(),
        short_name: shortName.trim(),
        color,
      });
      onSave(data);
    } catch (err) {
      setError(err.response?.data?.name?.[0] || "Failed to update.");
      setSaving(false);
    }
  };

  const handleAddPlayer = async () => {
    if (!newPlayerName.trim()) return;
    setAddingPlayer(true);
    try {
      const { data } = await createRosterPlayer(team.id, {
        name: newPlayerName.trim(),
        jersey_number: newPlayerJersey.trim(),
      });
      setRoster((prev) => [...prev, data]);
      setNewPlayerName("");
      setNewPlayerJersey("");
    } catch (err) {
      setError(err.response?.data?.name?.[0] || "Failed to add player.");
    }
    setAddingPlayer(false);
  };

  const handleDeletePlayer = async (playerId) => {
    try {
      await deleteRosterPlayer(team.id, playerId);
      setRoster((prev) => prev.filter((p) => p.id !== playerId));
    } catch { /* already gone */ }
  };

  const handlePlayerEdit = async (player, field, value) => {
    try {
      const { data } = await updateRosterPlayer(team.id, player.id, { [field]: value });
      setRoster((prev) => prev.map((p) => (p.id === data.id ? data : p)));
    } catch { /* silent */ }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-800">Edit Team</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Meta */}
          <div className="space-y-4">
            <div>
              <label className="app-label">Team Name *</label>
              <input className="app-input" value={name} onChange={(e) => setName(e.target.value)} />
              {duplicate && (
                <p className="mt-1 flex items-center gap-1 text-xs text-amber-600">
                  <AlertTriangle size={12} /> A team with this name already exists.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="app-label">Short Name</label>
                <input className="app-input" value={shortName} onChange={(e) => setShortName(e.target.value)} />
              </div>
              <div>
                <label className="app-label">Colour</label>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-6 w-6 rounded-full border-2 transition ${
                        color === c ? "border-slate-800 scale-110" : "border-transparent"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Roster */}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">Roster ({roster.length})</h3>

            {roster.length === 0 && (
              <p className="mb-3 text-xs text-slate-400 italic">No players yet — add some below.</p>
            )}

            <div className="space-y-1.5 mb-3">
              {roster.map((p) => (
                <RosterRow
                  key={p.id}
                  player={p}
                  onEdit={handlePlayerEdit}
                  onDelete={() => handleDeletePlayer(p.id)}
                />
              ))}
            </div>

            {/* Add player inline */}
            <div className="flex items-center gap-2">
              <input
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
                placeholder="Player name"
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddPlayer())}
              />
              <input
                className="w-16 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-center text-sm placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100"
                placeholder="#"
                value={newPlayerJersey}
                onChange={(e) => setNewPlayerJersey(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddPlayer())}
              />
              <button
                onClick={handleAddPlayer}
                disabled={addingPlayer || !newPlayerName.trim()}
                className="btn-primary px-3 py-1.5 text-xs"
              >
                {addingPlayer ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                Add
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p className="px-6 py-2 text-sm text-red-600">{error}</p>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSaveMeta} disabled={saving || !name.trim()} className="btn-primary">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Save Team
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

// ── Roster Row (inline edit) ────────────────────────────────────────

function RosterRow({ player, onEdit, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(player.name);
  const [jersey, setJersey] = useState(player.jersey_number || "");
  const inputRef = useRef(null);

  useEffect(() => {
    if (editing && inputRef.current) inputRef.current.focus();
  }, [editing]);

  const save = () => {
    if (name.trim() !== player.name) onEdit(player, "name", name.trim());
    if (jersey.trim() !== (player.jersey_number || "")) onEdit(player, "jersey_number", jersey.trim());
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/30 px-3 py-1.5">
        <input
          ref={inputRef}
          className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-sm focus:border-blue-400 focus:outline-none"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        <input
          className="w-14 rounded border border-slate-200 bg-white px-2 py-1 text-center text-sm focus:border-blue-400 focus:outline-none"
          value={jersey}
          onChange={(e) => setJersey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        <button onClick={save} className="rounded p-1 text-green-600 hover:bg-green-50">
          <Check size={14} />
        </button>
        <button onClick={() => setEditing(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="group flex items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-slate-50">
      {player.jersey_number && (
        <span className="w-8 text-center text-xs font-semibold text-slate-500">#{player.jersey_number}</span>
      )}
      <span className="flex-1 text-sm text-slate-700">{player.name}</span>
      <button
        onClick={() => setEditing(true)}
        className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-600 transition"
      >
        <Pencil size={13} />
      </button>
      <button
        onClick={onDelete}
        className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-500 transition"
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

// ── Shared Modals ───────────────────────────────────────────────────

function ModalBackdrop({ children, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  return (
    <div
      ref={ref}
      onClick={(e) => e.target === ref.current && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      {children}
    </div>
  );
}

function ConfirmModal({ title, message, confirmLabel, loading, onConfirm, onCancel }) {
  return (
    <ModalBackdrop onClose={onCancel}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100">
            <AlertTriangle size={20} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
            <p className="mt-1 text-sm text-gray-500">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} disabled={loading} className="btn-secondary">Cancel</button>
          <button onClick={onConfirm} disabled={loading} className="btn-danger">
            {loading && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
