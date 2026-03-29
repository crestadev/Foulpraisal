import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  UsersRound,
  ArrowLeft,
  Pencil,
  Trash2,
  Loader2,
  Swords,
  BarChart3,
  CalendarDays,
  ImagePlus,
  X,
  AlertTriangle,
  Check,
  UserPlus,
} from "lucide-react";
import {
  getTeam,
  updateTeam,
  deleteTeam,
  uploadTeamLogo,
  removeTeamLogo,
  createRosterPlayer,
  updateRosterPlayer,
  deleteRosterPlayer,
} from "../api/teams";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import TeamAnalytics from "../components/teams/TeamAnalytics";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";

export default function TeamDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isSystemOwner, roleName } = useAccess();
  const isAdmin = isSystemOwner || ["org_admin", "system_owner"].includes(roleName);
  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    getTeam(id)
      .then(({ data }) => setTeam(data))
      .catch((err) => setError(err.response?.status === 404 ? "Team not found." : "Failed to load team."))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleTeamUpdate = (updated) => setTeam((prev) => ({ ...prev, ...updated }));

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${team.name}" and all its data?`)) return;
    try {
      await deleteTeam(id);
      navigate("/teams", { replace: true });
    } catch { /* silent */ }
  };

  if (loading) {
    return (
      <>
        <Header title="Team" />
        <PageContainer>
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        </PageContainer>
      </>
    );
  }

  if (error || !team) {
    return (
      <>
        <Header title="Team" />
        <PageContainer>
          <div className="flex flex-col items-center gap-4 py-20">
            <AlertTriangle size={36} className="text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">{error || "Team not found."}</p>
            <button onClick={() => navigate("/teams")} className="btn-secondary text-xs">
              <ArrowLeft size={14} /> Back to Teams
            </button>
          </div>
        </PageContainer>
      </>
    );
  }

  const canModify = isAdmin || team.created_by === user?.id;

  const matches = team.matches || [];
  const matchCount = team.match_count || matches.length;
  const analysisCount = team.completed_analysis_count || 0;
  const latestDate = team.latest_match_date
    ? new Date(team.latest_match_date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;

  return (
    <>
      <Header title={team.name} />
      <PageContainer className="space-y-6">

        {/* ── Back link ── */}
        <button
          onClick={() => navigate("/teams")}
          className="flex items-center gap-1 text-xs text-slate-500 hover:text-blue-600 transition dark:text-slate-400 dark:hover:text-blue-400"
        >
          <ArrowLeft size={14} /> Back to Teams
        </button>

        {/* ── Team Header ── */}
        <div className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:flex-row sm:items-start">
          {/* Logo + upload */}
          <TeamLogoSection team={team} onUpdate={handleTeamUpdate} canModify={canModify} />

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 truncate">{team.name}</h1>
                <div className="mt-1 flex items-center gap-2">
                  {team.short_name && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                      {team.short_name}
                    </span>
                  )}
                  <span
                    className="h-3 w-3 rounded-full border border-slate-200 dark:border-slate-600"
                    style={{ backgroundColor: team.color }}
                  />
                </div>
              </div>
              {canModify && (
                <button
                  onClick={handleDelete}
                  className="btn-secondary border-red-200 text-red-600 px-3 py-1.5 text-xs hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-900/20"
                >
                  <Trash2 size={13} /> Delete
                </button>
              )}
            </div>

            {/* Stats row */}
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard icon={Swords} label="Matches" value={matchCount} />
              <StatCard icon={BarChart3} label="Analyzed" value={analysisCount} />
              <StatCard icon={CalendarDays} label="Latest" value={latestDate || "—"} isText />
              <StatCard icon={UsersRound} label="Players" value={team.player_count || team.roster_players?.length || 0} />
            </div>
          </div>
        </div>

        {/* ── Analytics Section ── */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-700">
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 size={16} /> Analytics
            </h2>
          </div>
          <div className="px-6 py-5">
            <TeamAnalytics teamId={team.id} />
          </div>
        </div>

        {/* ── Roster Section ── */}
        <RosterSection team={team} onUpdate={handleTeamUpdate} canModify={canModify} />
      </PageContainer>
    </>
  );
}

// ── Team Logo Section ───────────────────────────────────────────────

function TeamLogoSection({ team, onUpdate, canModify }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [logoError, setLogoError] = useState("");

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError("");
    setUploading(true);
    try {
      const { data } = await uploadTeamLogo(team.id, file);
      onUpdate(data);
    } catch (err) {
      setLogoError(err.response?.data?.detail || "Upload failed.");
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleRemove = async () => {
    setUploading(true);
    try {
      const { data } = await removeTeamLogo(team.id);
      onUpdate(data);
    } catch { /* silent */ }
    setUploading(false);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative group">
        {team.logo_url ? (
          <img
            src={team.logo_url}
            alt={team.name}
            className="h-20 w-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-600"
          />
        ) : (
          <div
            className="flex h-20 w-20 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-600"
            style={{ backgroundColor: (team.color || "#3b82f6") + "18" }}
          >
            <UsersRound size={32} style={{ color: team.color || "#3b82f6" }} />
          </div>
        )}
        {/* Overlay */}
        {canModify && (
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition"
          >
            {uploading ? (
              <Loader2 size={20} className="animate-spin text-white" />
            ) : (
              <ImagePlus size={20} className="text-white" />
            )}
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />
      {canModify && (
        <div className="flex gap-1">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="text-[10px] text-blue-600 hover:underline dark:text-blue-400"
          >
            {team.logo_url ? "Change" : "Upload"} logo
          </button>
          {team.logo_url && (
            <>
              <span className="text-[10px] text-slate-300 dark:text-slate-600">|</span>
              <button
                onClick={handleRemove}
                disabled={uploading}
                className="text-[10px] text-red-500 hover:underline dark:text-red-400"
              >
                Remove
              </button>
            </>
          )}
        </div>
      )}
      {logoError && <p className="text-[10px] text-red-500 max-w-[120px] text-center">{logoError}</p>}
    </div>
  );
}

// ── Stat Card ───────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, isText }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/50">
      <Icon size={16} className="text-slate-400 dark:text-slate-500 shrink-0" />
      <div className="min-w-0">
        <p className="text-[10px] text-slate-400 dark:text-slate-500">{label}</p>
        <p className={`text-sm font-bold truncate ${isText ? "text-slate-500 dark:text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>
          {value}
        </p>
      </div>
    </div>
  );
}

// ── Roster Section ──────────────────────────────────────────────────

function RosterSection({ team, onUpdate, canModify }) {
  const [roster, setRoster] = useState(team.roster_players || []);
  const [newName, setNewName] = useState("");
  const [newJersey, setNewJersey] = useState("");
  const [adding, setAdding] = useState(false);

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const { data } = await createRosterPlayer(team.id, {
        name: newName.trim(),
        jersey_number: newJersey.trim(),
      });
      setRoster((prev) => [...prev, data]);
      setNewName("");
      setNewJersey("");
    } catch { /* silent */ }
    setAdding(false);
  };

  const handleDelete = async (playerId) => {
    try {
      await deleteRosterPlayer(team.id, playerId);
      setRoster((prev) => prev.filter((p) => p.id !== playerId));
    } catch { /* already gone */ }
  };

  const handleEdit = async (player, field, value) => {
    try {
      const { data } = await updateRosterPlayer(team.id, player.id, { [field]: value });
      setRoster((prev) => prev.map((p) => (p.id === data.id ? data : p)));
    } catch { /* silent */ }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-700">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
          Roster ({roster.length})
        </h2>
      </div>

      <div className="px-6 py-4 space-y-2">
        {roster.length === 0 && (
          <p className="text-xs text-slate-400 dark:text-slate-500 italic pb-2">
            No players in the roster yet.
          </p>
        )}

        {roster.map((p) => (
          <RosterDetailRow key={p.id} player={p} onEdit={handleEdit} onDelete={() => handleDelete(p.id)} canModify={canModify} />
        ))}

        {/* Add player */}
        {canModify && <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
          <input
            className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500"
            placeholder="Player name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAdd())}
          />
          <input
            className="w-16 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-center text-sm placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500"
            placeholder="#"
            value={newJersey}
            onChange={(e) => setNewJersey(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAdd())}
          />
          <button onClick={handleAdd} disabled={adding || !newName.trim()} className="btn-primary px-3 py-1.5 text-xs">
            {adding ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            Add
          </button>
        </div>}
      </div>
    </div>
  );
}

function RosterDetailRow({ player, onEdit, onDelete, canModify }) {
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
      {canModify && (
        <button
          onClick={() => setEditing(true)}
          className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-600 transition dark:hover:bg-slate-600 dark:hover:text-slate-200"
        >
          <Pencil size={13} />
        </button>
      )}
      {canModify && (
        <button
          onClick={onDelete}
          className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-500 transition dark:hover:bg-red-900/20 dark:hover:text-red-400"
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );
}
