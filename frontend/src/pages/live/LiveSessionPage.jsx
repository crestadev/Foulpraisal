/**
 * LiveSessionPage — handles the full session lifecycle.
 *
 * Phase from session status:
 *   created  → source selection (screen share button)
 *   running  → live capture view
 *   stopped  → post-live review
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import LiveSourceSelector from "../../components/live/LiveSourceSelector";
import LiveCaptureView from "../../components/live/LiveCaptureView";
import PostLiveReviewView from "../../components/live/PostLiveReviewView";
import useLiveSource from "../../hooks/useLiveSource";
import useLiveRecorder from "../../hooks/useLiveRecorder";
import useRollingBuffer from "../../hooks/useRollingBuffer";
import useManualTrigger from "../../hooks/useManualTrigger";
import * as liveApi from "../../api/live";

export default function LiveSessionPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Override phase when transitioning from running → review in same page visit
  const [forcePhase, setForcePhase] = useState(null);

  const source = useLiveSource();
  const masterRecorder = useLiveRecorder();
  const rollingBuffer = useRollingBuffer(config?.min_buffer_seconds ?? 12);

  const manualTrigger = useManualTrigger({
    sessionId: id,
    masterRecorder,
    config,
  });

  const stoppingRef = useRef(false);
  const initRef = useRef(false);

  // ── Load config + session + incidents on mount ────────────────────
  useEffect(() => {
    liveApi.getConfig().then(({ data }) => setConfig(data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    async function loadInitialData() {
      try {
        const { data: sess } = await liveApi.getSession(id);
        setSession(sess);

        // Always load incidents for this session
        const { data: incs } = await liveApi.getSessionIncidents(id);
        manualTrigger.setIncidents(incs);
      } catch (err) {
        setError(err.response?.data?.detail || "Session not found.");
      } finally {
        setLoading(false);
      }
    }
    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ── Determine phase from session status or override ───────────────
  const phase = forcePhase
    || (session?.status === "running" ? "running"
    : session?.status === "stopped" || session?.status === "failed" ? "review"
    : "select");

  // ── Detect external screen share stop → force session stop ────────
  useEffect(() => {
    if (phase === "running" && !source.active && !stoppingRef.current && session?.status === "running") {
      handleStopSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.active, phase]);

  // ── Handlers ──────────────────────────────────────────────────────

  const handleStartScreenShare = useCallback(async () => {
    setError(null);

    // 1. Start screen share
    const stream = await source.startScreenShare();
    if (!stream) return;

    // 2. Start session on backend
    try {
      const { data } = await liveApi.startSession(id);
      setSession(data);
    } catch (err) {
      source.stopScreenShare();
      setError(err.response?.data?.detail || "Failed to start session.");
      return;
    }

    // 3. Start recording & buffering
    masterRecorder.startRecording(stream);
    rollingBuffer.startBuffering(stream);
    setForcePhase("running");
  }, [id, source, masterRecorder, rollingBuffer]);

  const handleStopSession = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;

    try {
      // Stop buffering & recording — but DO NOT stop polling yet
      // (incidents may still be processing from segments)
      rollingBuffer.stopBuffering();
      const fullBlob = await masterRecorder.stopRecording();
      source.stopScreenShare();

      // Stop session on backend + upload full recording
      await liveApi.stopSession(id, fullBlob);

      // Refresh session and incidents
      const { data: freshSession } = await liveApi.getSession(id);
      setSession(freshSession);
      const { data: incs } = await liveApi.getSessionIncidents(id);
      manualTrigger.setIncidents(incs);

      // Restart polling for any incidents still processing
      manualTrigger.resumePollingForActive(incs);

      setForcePhase("review");
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to stop session.");
    } finally {
      stoppingRef.current = false;
    }
  }, [id, masterRecorder, rollingBuffer, source, manualTrigger]);

  const handleTrigger = useCallback(() => {
    manualTrigger.trigger();
  }, [manualTrigger]);

  const handleDeleteSession = useCallback(async () => {
    try {
      await liveApi.deleteSession(id);
      navigate("/live-mode");
    } catch (err) {
      setError(err.response?.data?.detail || "Delete failed.");
    }
  }, [id, navigate]);

  const handleRefresh = useCallback(async () => {
    try {
      const { data: sess } = await liveApi.getSession(id);
      setSession(sess);
      const { data: incs } = await liveApi.getSessionIncidents(id);
      manualTrigger.setIncidents(incs);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ── Render ────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-red-400">{error}</p>
      </div>
    );
  }

  // POST-LIVE REVIEW
  if (phase === "review" && session) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-6">
        <PostLiveReviewView
          session={session}
          incidents={manualTrigger.incidents}
          onRefresh={handleRefresh}
          onDeleteSession={handleDeleteSession}
        />
      </div>
    );
  }

  // LIVE CAPTURE
  if (phase === "running" && session) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-6">
        <LiveCaptureView
          session={session}
          stream={source.stream}
          sourceType={session.source_type}
          incidents={manualTrigger.incidents}
          triggering={manualTrigger.triggering}
          triggerError={manualTrigger.triggerError}
          onTrigger={handleTrigger}
          onStop={handleStopSession}
          bufferedSeconds={rollingBuffer.bufferedSeconds}
          config={config}
        />
      </div>
    );
  }

  // SOURCE SELECTION (session is "created")
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {session?.name && (
        <h2 className="text-lg font-bold text-slate-200 mb-4 text-center">
          {session.name}
        </h2>
      )}
      <LiveSourceSelector
        onStartScreen={handleStartScreenShare}
        error={error || source.error}
        loading={false}
      />
    </div>
  );
}
