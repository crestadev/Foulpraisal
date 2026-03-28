/**
 * PostLiveReviewView — shown after session stops.
 * Main area: full session video. Side: incident list + detail + review controls.
 */
import { useState, useRef, useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import FullSessionPlayer from "./FullSessionPlayer";
import IncidentList from "./IncidentList";
import IncidentDetailPanel from "./IncidentDetailPanel";
import SessionSummaryCard from "./SessionSummaryCard";
import DeleteSessionDialog from "./DeleteSessionDialog";

export default function PostLiveReviewView({
  session,
  incidents,
  onRefresh,
  onDeleteSession,
}) {
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const playerRef = useRef(null);

  const handleSelectIncident = useCallback(
    (incident) => {
      setSelectedIncident(incident);
      // Seek the full session video to the incident offset
      if (playerRef.current && incident.offset_seconds != null) {
        const seekTime = Math.max(0, incident.offset_seconds - (incident.pre_trigger_seconds ?? 8));
        playerRef.current.seekTo(seekTime);
      }
    },
    []
  );

  const handleJumpToFullVideo = useCallback((seconds) => {
    if (playerRef.current) {
      playerRef.current.seekTo(seconds);
    }
  }, []);

  const handleDeleteSession = () => {
    setShowDeleteDialog(false);
    onDeleteSession?.();
  };

  // Auto-refresh while any incident is still processing
  useEffect(() => {
    const terminal = ["ready_for_review", "reviewed", "dismissed", "failed"];
    const hasActive = incidents.some((inc) => !terminal.includes(inc.status));
    if (!hasActive) return;

    const id = setInterval(() => {
      onRefresh?.();
    }, 1500);
    return () => clearInterval(id);
  }, [incidents, onRefresh]);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/live-mode"
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h2 className="text-lg font-bold text-slate-200">
              {session?.name || "Post-Live Review"}
            </h2>
            <p className="text-xs text-slate-500">Session #{session?.id}</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-700 px-3 py-1 text-xs font-medium text-slate-300">
          Session {session?.status}
        </span>
      </div>

      <div className="flex flex-col lg:flex-row gap-4">
        {/* Main area — full session player */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <FullSessionPlayer ref={playerRef} src={session?.full_recording_url} />

          {/* Session Summary */}
          <SessionSummaryCard
            session={session}
            onDelete={() => setShowDeleteDialog(true)}
          />
        </div>

        {/* Side panel — incidents + detail */}
        <div className="lg:w-[420px] shrink-0 flex flex-col gap-3 overflow-y-auto max-h-[85vh]">
          {/* Incident list */}
          <div className="rounded-xl border border-slate-700 bg-slate-800/60 p-4">
            <h3 className="text-sm font-semibold text-slate-200 mb-2">
              Incidents ({incidents.length})
            </h3>
            <IncidentList
              incidents={incidents}
              selectedId={selectedIncident?.id}
              onSelect={handleSelectIncident}
            />
          </div>

          {/* Selected incident detail */}
          <div className="rounded-xl border border-slate-700 bg-slate-800/60 min-h-[200px]">
            <IncidentDetailPanel
              incident={
                selectedIncident
                  ? incidents.find((i) => i.id === selectedIncident.id) || selectedIncident
                  : null
              }
              onUpdate={onRefresh}
              onJumpToFullVideo={handleJumpToFullVideo}
            />
          </div>
        </div>
      </div>

      <DeleteSessionDialog
        open={showDeleteDialog}
        onConfirm={handleDeleteSession}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
