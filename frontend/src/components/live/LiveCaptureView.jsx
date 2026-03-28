/**
 * LiveCaptureView — shown while a live session is running.
 * Displays preview, LIVE badge, buffer status, session timer, trigger button, and incident queue.
 */
import { useRef, useEffect, useState } from "react";
import { Radio, Square, Database } from "lucide-react";
import ManualTriggerButton from "./ManualTriggerButton";
import IncidentList from "./IncidentList";
import IncidentDetailPanel from "./IncidentDetailPanel";

function useSessionTimer(startedAt) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const start = new Date(startedAt).getTime();
    const tick = () => setElapsed(Math.floor((Date.now() - start) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export default function LiveCaptureView({
  session,
  stream,
  sourceType,
  incidents,
  triggering,
  triggerError,
  onTrigger,
  onStop,
  bufferedSeconds = 0,
  config,
}) {
  const videoRef = useRef(null);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const timer = useSessionTimer(session?.started_at);

  const minBuffer = config?.min_buffer_seconds ?? 8;
  const bufferReady = bufferedSeconds >= minBuffer;

  // Attach stream to preview video element
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-full">
      {/* Main area — live preview */}
      <div className="flex-1 flex flex-col gap-4">
        {/* Header bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white animate-pulse">
              <Radio size={12} />
              LIVE
            </span>
            <span className="text-sm font-mono text-slate-300">{timer}</span>
            <span className="text-xs text-slate-500 capitalize">
              {session?.name || sourceType || "screen"}
            </span>
            {/* Buffer status badge */}
            <span
              className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                bufferReady
                  ? "bg-green-900/40 text-green-400"
                  : "bg-amber-900/40 text-amber-400"
              }`}
            >
              <Database size={11} />
              {bufferReady
                ? "Buffer ready"
                : `Buffer: ${Math.floor(bufferedSeconds)}s / ${minBuffer}s`}
            </span>
          </div>
          <button
            onClick={onStop}
            className="flex items-center gap-2 rounded-lg bg-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-600 transition"
          >
            <Square size={14} />
            Stop Session
          </button>
        </div>

        {/* Preview */}
        <div className="relative rounded-xl overflow-hidden bg-black flex-1 min-h-[300px]">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-contain"
          />
        </div>

        {/* Trigger */}
        <div className="flex flex-col items-center gap-2">
          {triggerError && (
            <div className="rounded-lg border border-red-800/50 bg-red-900/20 px-4 py-2 text-xs text-red-400 max-w-md text-center">
              {triggerError}
            </div>
          )}
          <ManualTriggerButton
            onClick={onTrigger}
            disabled={triggering}
            bufferReady={bufferReady}
            bufferedSeconds={bufferedSeconds}
            minBufferSeconds={minBuffer}
          />
        </div>
      </div>

      {/* Side panel — incident queue + detail */}
      <div className="lg:w-[360px] shrink-0 flex flex-col gap-3 overflow-y-auto max-h-[85vh]">
        {/* Incident list */}
        <div className="rounded-xl border border-slate-700 bg-slate-800/60 p-4">
          <h3 className="text-sm font-semibold text-slate-200">
            Incidents ({incidents.length})
          </h3>
          <IncidentList
            incidents={incidents}
            selectedId={selectedIncident?.id}
            onSelect={setSelectedIncident}
          />
        </div>

        {/* Incident detail (live mode — compact, no review actions) */}
        <div className="rounded-xl border border-slate-700 bg-slate-800/60 min-h-[120px]">
          <IncidentDetailPanel
            incident={
              selectedIncident
                ? incidents.find((i) => i.id === selectedIncident.id) || selectedIncident
                : null
            }
            mode="live"
          />
        </div>
      </div>
    </div>
  );
}
