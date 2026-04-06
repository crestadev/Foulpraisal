import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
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
  XCircle,
  Eye,
  CalendarDays,
  Swords,
  BarChart3,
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
import { PageContainer, Pagination } from "../components/ui";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";

// ── Colour presets ──────────────────────────────────────────────────

const COLOR_PRESETS = [
  "#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6", "#6366f1",
  "#84cc16", "#e11d48",
];

const TEAMS_PAGE_SIZE = 9;

const SORT_OPTIONS = [
  { value: "name-asc", label: "Name A-Z" },
  { value: "name-desc", label: "Name Z-A" },
  { value: "most-matches", label: "Most Matches" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
];

export default function Teams() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isSystemOwner, roleName, isTeamManager, managedTeamIds, canManageTeam, hasPermission } = useAccess();
  const isAdmin = isSystemOwner || ["org_admin", "system_owner"].includes(roleName);
  const canCreateTeams = hasPermission("teams.manage:any"); // Only org_admin/system_owner
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  /* Controls */
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("most-matches");
  const [page, setPage] = useState(1);
  const [viewFilter, setViewFilter] = useState("all"); // "all" | "mine"

  const load = useCallback(() => {
    listTeams()
      .then(({ data }) => setTeams(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreated = async () => {
    setShowCreate(false);
    await load();
  };

  const handleUpdated = async () => {
    setEditingTeam(null);
    await load();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTeam(deleteTarget.id);
      await load();
    } catch { /* already gone */ }
    setDeleting(false);
    setDeleteTarget(null);
  };

  /* ── Derived data ── */
  const filteredTeams = useMemo(() => {
    let list = teams;

    // Team managers only see their assigned teams
    if (isTeamManager && managedTeamIds?.length > 0) {
      const idSet = new Set(managedTeamIds);
      list = list.filter((t) => idSet.has(t.id));
    }

    // ownership filter
    if (viewFilter === "mine" && user?.id) {
      list = list.filter((t) => t.created_by === user.id);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((t) =>
        t.name.toLowerCase().includes(q) ||
        (t.short_name || "").toLowerCase().includes(q) ||
        (t.recent_opponents || []).some((o) => o.toLowerCase().includes(q))
      );
    }

    list = [...list];
    switch (sortBy) {
      case "name-desc":
        list.sort((a, b) => b.name.localeCompare(a.name));
        break;
      case "most-matches":
        list.sort((a, b) => (b.match_count || 0) - (a.match_count || 0));
        break;
      case "newest":
        list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        break;
      case "oldest":
        list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        break;
      default:
        list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [teams, search, sortBy, viewFilter, user?.id, isTeamManager, managedTeamIds]);

  useEffect(() => { setPage(1); }, [search, sortBy, viewFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTeams.length / TEAMS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedTeams = filteredTeams.slice((safePage - 1) * TEAMS_PAGE_SIZE, safePage * TEAMS_PAGE_SIZE);

  return (
    <>
      <Header title={isTeamManager ? "My Teams" : "Teams"} />
      <PageContainer className="space-y-5">

        {/* ── Toolbar ── */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {filteredTeams.length} team{filteredTeams.length !== 1 && "s"}
            {search.trim() && ` · ${filteredTeams.length} shown`}
          </p>

          {/* View filter chips */}
          {!isAdmin && !isTeamManager && roleName !== "analyst" && (
            <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
              {[{ value: "all", label: "All Teams" }, { value: "mine", label: "My Created" }].map((f) => (
                <button
                  key={f.value}
                  onClick={() => setViewFilter(f.value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    viewFilter === f.value
                      ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {canCreateTeams && (
            <button onClick={() => setShowCreate(true)} className="btn-primary shrink-0">
              <Plus size={16} /> Create Team
            </button>
          )}
        </div>

        {/* ── Search + Sort ── */}
        {!loading && teams.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teams or opponents…"
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 w-full sm:w-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder:text-slate-500"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        )}

        {/* ── Content ── */}
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        ) : teams.length === 0 ? (
          <EmptyTeams onCreate={canCreateTeams ? () => setShowCreate(true) : null} />
        ) : filteredTeams.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="flex flex-col items-center gap-3 py-16 px-6 text-center">
              <XCircle size={32} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500 dark:text-slate-400">No teams match your search.</p>
              <button onClick={() => setSearch("")} className="btn-secondary px-4 py-1.5 text-xs">
                Clear search
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pagedTeams.map((t) => (
                <TeamCard
                  key={t.id}
                  team={t}
                  currentUserId={user?.id}
                  isAdmin={isAdmin}
                  canManageTeamFn={canManageTeam}
                  onOpen={() => navigate(`/app/teams/${t.id}`)}
                  onEdit={() => setEditingTeam(t)}
                  onDelete={() => setDeleteTarget(t)}
                />
              ))}
            </div>
            <Pagination
              page={safePage}
              totalPages={totalPages}
              count={filteredTeams.length}
              onPageChange={setPage}
              className="pt-2"
            />
          </>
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

// ── Team Logo / Fallback ────────────────────────────────────────────

function TeamLogo({ team, size = "md" }) {
  const sizes = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-14 w-14 text-lg",
    xl: "h-20 w-20 text-2xl",
  };
  const iconSizes = { sm: 14, md: 18, lg: 24, xl: 32 };
  const cls = sizes[size] || sizes.md;

  if (team.logo_url) {
    return (
      <img
        src={team.logo_url}
        alt={team.name}
        className={`${cls} shrink-0 rounded-xl object-cover`}
      />
    );
  }

  return (
    <div
      className={`${cls} flex shrink-0 items-center justify-center rounded-xl`}
      style={{ backgroundColor: (team.color || "#3b82f6") + "18" }}
    >
      <UsersRound size={iconSizes[size] || 18} style={{ color: team.color || "#3b82f6" }} />
    </div>
  );
}

// ── Team Card ───────────────────────────────────────────────────────

function TeamCard({ team, currentUserId, isAdmin, canManageTeamFn, onOpen, onEdit, onDelete }) {
  const canModify = isAdmin || canManageTeamFn(team.id);
  const canDeleteTeam = isAdmin;  // Only org_admin / system_owner can delete teams
  const matchCount = team.match_count || 0;
  const latestDate = team.latest_match_date
    ? new Date(team.latest_match_date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;
  const opponents = team.recent_opponents || [];
  const analysisCount = team.completed_analysis_count || 0;
  const playerCount = team.player_count || team.roster_players?.length || 0;

  return (
    <div
      className="group flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 dark:border-slate-700 dark:bg-slate-800 cursor-pointer"
      onClick={onOpen}
    >
      <div className="flex-1 p-5">
        {/* Header */}
        <div className="mb-3 flex items-center gap-3">
          <TeamLogo team={team} size="md" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-slate-800 dark:text-slate-100">
              {team.name}
            </h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 h-[16px]">
              {playerCount} player{playerCount !== 1 && "s"}
              {team.short_name && <span className="ml-1.5">&middot; {team.short_name}</span>}
            </p>
          </div>
          <span
            className="h-4 w-4 shrink-0 rounded-full border border-slate-200 dark:border-slate-600"
            style={{ backgroundColor: team.color }}
            title={team.color}
          />
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 mb-3">
          <StatItem icon={Swords} label="Matches" value={matchCount} />
          <StatItem icon={BarChart3} label="Analyzed" value={analysisCount} />
          <StatItem icon={CalendarDays} label="Latest" value={latestDate || "—"} isText />
          <StatItem icon={UsersRound} label="Players" value={playerCount} />
        </div>

        {/* Recent opponents */}
        <div className="h-[24px] overflow-hidden">
          {opponents.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              <span className="text-[10px] text-slate-400 dark:text-slate-500 mr-0.5 leading-[20px]">vs</span>
              {opponents.slice(0, 3).map((o, i) => (
                <span
                  key={i}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                >
                  {o}
                </span>
              ))}
              {opponents.length > 3 && (
                <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] text-slate-400 dark:bg-slate-700 dark:text-slate-500">
                  +{opponents.length - 3}
                </span>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">No matches yet</p>
          )}
        </div>
      </div>

      {/* Actions */}
      <div
        className="flex items-center gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onOpen} className="btn-secondary px-3 py-1.5 text-xs">
          <Eye size={13} /> View
        </button>
        {canModify && (
          <button onClick={onEdit} className="btn-secondary px-3 py-1.5 text-xs">
            <Pencil size={13} /> Edit
          </button>
        )}
        {canDeleteTeam && (
          <button
            onClick={onDelete}
            className="btn-secondary ml-auto border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-900/20"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function StatItem({ icon: Icon, label, value, isText }) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon size={12} className="text-slate-400 dark:text-slate-500 shrink-0" />
      <span className="text-[11px] text-slate-400 dark:text-slate-500">{label}</span>
      <span className={`ml-auto text-[11px] font-semibold ${isText ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200"}`}>
        {value}
      </span>
    </div>
  );
}

// ── Empty state ─────────────────────────────────────────────────────

function EmptyTeams({ onCreate }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-200 bg-white py-20 text-center dark:border-slate-700 dark:bg-slate-800">
      <UsersRound size={40} className="text-slate-300 dark:text-slate-600" />
      <div>
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">No teams yet</p>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
          {onCreate
            ? "Teams appear when you assign them to analyzed matches, or you can create one now to get started."
            : "No teams have been created in this organization yet."}
        </p>
      </div>
      {onCreate && (
        <button onClick={onCreate} className="btn-primary">
          <Plus size={16} /> Create your first team
        </button>
      )}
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
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800">
        <h2 className="mb-4 text-lg font-semibold text-slate-800 dark:text-slate-100">Create Team</h2>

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
            <label className="app-label">Team Color</label>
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
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl max-h-[90vh] flex flex-col dark:bg-slate-800">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-700">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Edit Team</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700">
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
                <label className="app-label">Color</label>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-6 w-6 rounded-full border-2 transition ${
                        color === c ? "border-slate-800 scale-110 dark:border-white" : "border-transparent"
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
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Roster ({roster.length})</h3>

            {roster.length === 0 && (
              <p className="mb-3 text-xs text-slate-400 dark:text-slate-500 italic">No players yet — add some below.</p>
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
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500"
                placeholder="Player name"
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddPlayer())}
              />
              <input
                className="w-16 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-center text-sm placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500"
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

        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4 dark:border-slate-700">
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
      <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/30 px-3 py-1.5 dark:border-blue-800 dark:bg-blue-900/20">
        <input
          ref={inputRef}
          className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-sm focus:border-blue-400 focus:outline-none dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        <input
          className="w-14 rounded border border-slate-200 bg-white px-2 py-1 text-center text-sm focus:border-blue-400 focus:outline-none dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
          value={jersey}
          onChange={(e) => setJersey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        <button onClick={save} className="rounded p-1 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20">
          <Check size={14} />
        </button>
        <button onClick={() => setEditing(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700">
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="group flex items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-700/50">
      {player.jersey_number && (
        <span className="w-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">#{player.jersey_number}</span>
      )}
      <span className="flex-1 text-sm text-slate-700 dark:text-slate-300">{player.name}</span>
      <button
        onClick={() => setEditing(true)}
        className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-600 transition dark:hover:bg-slate-600 dark:hover:text-slate-200"
      >
        <Pencil size={13} />
      </button>
      <button
        onClick={onDelete}
        className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-500 transition dark:hover:bg-red-900/20 dark:hover:text-red-400"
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
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
            <AlertTriangle size={20} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{message}</p>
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
