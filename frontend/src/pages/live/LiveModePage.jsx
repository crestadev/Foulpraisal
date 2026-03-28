/**
 * LiveModePage — session list entry point for Live Mode.
 * Shows all sessions for the org, with a "New Session" button.
 */
import { useState, useEffect, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Plus,
  Radio,
  Clock,
  CheckCircle,
  AlertTriangle,
  Play,
  StopCircle,
  Trash2,
} from "lucide-react";
import CreateSessionDialog from "../../components/live/CreateSessionDialog";
import * as liveApi from "../../api/live";

const statusConfig = {
  created: { icon: Clock, color: "text-slate-400", bg: "bg-slate-700", label: "Created" },
  running: { icon: Radio, color: "text-red-400", bg: "bg-red-900/30", label: "Live" },
  stopping: { icon: StopCircle, color: "text-yellow-400", bg: "bg-yellow-900/30", label: "Stopping" },
  stopped: { icon: CheckCircle, color: "text-green-400", bg: "bg-green-900/30", label: "Stopped" },
  failed: { icon: AlertTriangle, color: "text-red-400", bg: "bg-red-900/30", label: "Failed" },
};

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function formatDuration(seconds) {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}m ${s}s`;
}

export default function LiveModePage() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);

  const fetchSessions = useCallback(async () => {
    try {
      const { data } = await liveApi.getSessions();
      setSessions(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const handleCreate = async (name) => {
    setCreating(true);
    try {
      const { data } = await liveApi.createSession({ source_type: "screen", name });
      navigate(`/live-mode/session/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to create session.");
    } finally {
      setCreating(false);
      setShowCreate(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-200">Live Mode</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage live match sessions and review flagged incidents.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-lg"
        >
          <Plus size={16} />
          New Session
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-800/50 bg-red-900/20 px-4 py-2.5 text-sm text-red-400 flex items-center gap-2">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      {/* Sessions list */}
      {sessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="rounded-full bg-slate-800 p-5 mb-4">
            <Radio size={32} className="text-slate-500" />
          </div>
          <p className="text-sm text-slate-400 max-w-sm">
            No live sessions yet. Click "New Session" to start monitoring a match.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => {
            const cfg = statusConfig[s.status] || statusConfig.created;
            const Icon = cfg.icon;
            return (
              <Link
                key={s.id}
                to={`/live-mode/session/${s.id}`}
                className="flex items-center gap-4 rounded-xl border border-slate-700 bg-slate-800/60 p-4 hover:bg-slate-800 hover:border-slate-600 transition group"
              >
                {/* Status icon */}
                <div className={`rounded-full p-2.5 ${cfg.bg}`}>
                  <Icon size={18} className={cfg.color} />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-200 truncate">
                    {s.name || `Session #${s.id}`}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDate(s.created_at)}
                    {s.full_recording_duration_seconds
                      ? ` · ${formatDuration(s.full_recording_duration_seconds)}`
                      : ""}
                  </p>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-4 text-xs text-slate-400 shrink-0">
                  <span>
                    {s.total_incidents ?? 0} incident{(s.total_incidents ?? 0) !== 1 ? "s" : ""}
                  </span>
                  {s.pending_incidents > 0 && (
                    <span className="text-amber-400">{s.pending_incidents} pending</span>
                  )}
                </div>

                {/* Status badge */}
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${cfg.bg} ${cfg.color}`}>
                  {cfg.label}
                </span>

                {/* Arrow */}
                <Play size={14} className="text-slate-600 group-hover:text-slate-400 transition" />
              </Link>
            );
          })}
        </div>
      )}

      <CreateSessionDialog
        open={showCreate}
        onConfirm={handleCreate}
        onCancel={() => setShowCreate(false)}
        loading={creating}
      />
    </div>
  );
}
