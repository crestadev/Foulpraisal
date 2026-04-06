/**
 * LiveSessionPage — handles the full session lifecycle.
 *
 * Phase from session status:
 *   created  → source selection (multi-source picker)
 *   running  → live capture view
 *   stopped  → post-live review
 *
 * Supports all source types: screen, camera, virtual_camera, file_live, rtsp.
 * Browser sources use MediaStream + recording. Server sources (RTSP) are managed backend-side.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import TeamSetupStep from "../../components/live/TeamSetupStep";
import LiveSourceSelector from "../../components/live/LiveSourceSelector";
import LiveCaptureView from "../../components/live/LiveCaptureView";
import PostLiveReviewView from "../../components/live/PostLiveReviewView";
import useLiveSource from "../../hooks/useLiveSource";
import useLiveRecorder from "../../hooks/useLiveRecorder";
import useRollingBuffer from "../../hooks/useRollingBuffer";
import useManualTrigger from "../../hooks/useManualTrigger";
import useTrimReview from "../../hooks/useTrimReview";
import useAuth from "../../hooks/useAuth";
import PublishConfirmationModal from "../../components/live/PublishConfirmationModal";
import { isBrowserSource, isServerSource } from "../../utils/live/sourceConfig";
import * as liveApi from "../../api/live";
import useSubscriptionGate from "../../hooks/useSubscriptionGate";
import SubscriptionGateModal from "../../components/ui/SubscriptionGateModal";

export default function LiveSessionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { isPremium, isOrgAdmin, gate, gateModal } = useSubscriptionGate();
  const matchId = location.state?.matchId;

  const [session, setSession] = useState(null);
  const [config, setConfig] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [forcePhase, setForcePhase] = useState(null);
  const [showPublishModal, setShowPublishModal] = useState(false);

  const source = useLiveSource();
  const masterRecorder = useLiveRecorder();
  const rollingBuffer = useRollingBuffer(config?.min_buffer_seconds ?? 12);

  const manualTrigger = useManualTrigger({
    sessionId: id,
    masterRecorder,
    config,
  });

  const handleTrimIncidentCreated = useCallback((incident) => {
    manualTrigger.setIncidents((prev) => [...prev, incident]);
  }, [manualTrigger]);

  const trimReview = useTrimReview({
    sessionId: id,
    config,
    masterRecorder,
    onIncidentCreated: handleTrimIncidentCreated,
  });

  const stoppingRef = useRef(false);
  const initRef = useRef(false);
  const mountedRef = useRef(true);

  // Track mount/unmount to prevent auto-stop on navigation
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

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
        const { data: incs } = await liveApi.getSessionIncidents(id);
        manualTrigger.setIncidents(incs);
        try {
          const { data: evts } = await liveApi.getSessionEvents(id);
          setEvents(evts);
        } catch {}
      } catch (err) {
        setError(err.response?.data?.detail || "Session not found.");
      } finally {
        setLoading(false);
      }
    }
    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ── Team setup gate ────────────────────────────────────────────────
  const teamsReady = !!(session?.home_team && session?.away_team);

  const handleTeamsReady = useCallback(async (updatedSession) => {
    if (updatedSession) {
      setSession(updatedSession);
    } else {
      try {
        const { data } = await liveApi.getSession(id);
        setSession(data);
      } catch {}
    }
  }, [id]);

  // ── Determine phase from session status or override ───────────────
  const isActive = session?.status === "running" || session?.status === "stream_ready";
  const phase = forcePhase
    || (isActive ? "running"
    : session?.status === "stopped" || session?.status === "failed" ? "review"
    : "select");

  // ── Viewer mode: user is NOT the session creator ──────────────────
  // Use loose equality (==) to handle string/number type mismatch from API
  const isViewer = !!(session && user && String(session.created_by) !== String(user.id));

  // ── Navigation guard: warn operator before leaving during live session ──
  const isOperatorLive = isActive && !isViewer;

  const [showLeaveWarning, setShowLeaveWarning] = useState(false);
  const pendingNavRef = useRef(null);

  // Browser tab close / refresh warning
  useEffect(() => {
    if (!isOperatorLive) return;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isOperatorLive]);

  // In-app link click guard — intercepts all <a>/<Link> clicks in capture phase
  useEffect(() => {
    if (!isOperatorLive) return;
    const handler = (e) => {
      const anchor = e.target.closest("a[href]");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      // Skip external links, hash-only, and javascript: links
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
      // Skip links pointing to the current page
      if (href === window.location.pathname) return;
      // Block the navigation
      e.preventDefault();
      e.stopPropagation();
      pendingNavRef.current = href;
      setShowLeaveWarning(true);
    };
    document.addEventListener("click", handler, true); // capture phase
    return () => document.removeEventListener("click", handler, true);
  }, [isOperatorLive]);

  // In-app back/forward button guard (popstate)
  useEffect(() => {
    if (!isOperatorLive) return;
    window.history.pushState({ liveGuard: true }, "");
    const handler = () => {
      window.history.pushState({ liveGuard: true }, "");
      pendingNavRef.current = null; // back button, not a link
      setShowLeaveWarning(true);
    };
    window.addEventListener("popstate", handler);
    return () => {
      window.removeEventListener("popstate", handler);
      if (window.history.state?.liveGuard) window.history.back();
    };
  }, [isOperatorLive]);

  // ── Heartbeat + preview segment: operator sends while session is active ──
  const previewVideoRef = useRef(null);

  // ── Heartbeat: operator sends every 5s ─────────────────────────────
  useEffect(() => {
    if (!isActive || isViewer) return;
    const interval = setInterval(() => {
      liveApi.sendHeartbeat(id, true).catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, [id, isActive, isViewer]);

  // ── Preview segment recorder: captures 5-second WebM clips for viewers ──
  useEffect(() => {
    if (!isActive || isViewer) return;

    let stopped = false;
    let currentRecorder = null;

    const startSegment = () => {
      const v = previewVideoRef.current;
      if (!v || !v.srcObject || stopped) return;

      const stream = v.srcObject;
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";

      try {
        const recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: 800_000, // 800kbps — good quality, small files
        });
        const chunks = [];

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          if (chunks.length > 0 && !stopped) {
            const blob = new Blob(chunks, { type: mimeType });
            liveApi.uploadPreviewSegment(id, blob).catch(() => {});
          }
          // Start next segment immediately
          if (!stopped) {
            setTimeout(startSegment, 100);
          }
        };

        recorder.start();
        currentRecorder = recorder;

        // Stop after 5 seconds to produce a self-contained, playable file
        setTimeout(() => {
          if (recorder.state === "recording") {
            recorder.stop();
          }
        }, 5000);
      } catch {
        // MediaRecorder not supported / stream ended — retry in 2s
        if (!stopped) setTimeout(startSegment, 2000);
      }
    };

    // Wait 1s for the video to be playing before starting segments
    const startDelay = setTimeout(startSegment, 1000);

    return () => {
      stopped = true;
      clearTimeout(startDelay);
      if (currentRecorder && currentRecorder.state === "recording") {
        try { currentRecorder.stop(); } catch {}
      }
    };
  }, [id, isActive, isViewer]);

  // ── Viewer: poll session + incidents while watching ────────────────
  useEffect(() => {
    if (!isViewer || !isActive) return;
    const interval = setInterval(async () => {
      try {
        const { data: sess } = await liveApi.getSession(id);
        setSession(sess);
        const { data: incs } = await liveApi.getSessionIncidents(id);
        manualTrigger.setIncidents(incs);
        try {
          const { data: evts } = await liveApi.getSessionEvents(id);
          setEvents(evts);
        } catch {}
        // If session ended, jump to review
        if (sess.status === "stopped" || sess.status === "failed") {
          setForcePhase("review");
        }
      } catch {}
    }, 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isViewer, isActive]);

  // ── Detect external source stop → force session stop (browser sources only) ──
  // Guard: skip if component unmounted (e.g. user navigated away)
  useEffect(() => {
    if (
      phase === "running" &&
      !isViewer &&
      !source.active &&
      !stoppingRef.current &&
      isActive &&
      mountedRef.current &&
      isBrowserSource(session?.source_type)
    ) {
      handleStopSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.active, phase]);

  // ── Poll source status for server sources ─────────────────────────
  useEffect(() => {
    if (phase !== "running" || !session || !isServerSource(session.source_type)) return;

    const interval = setInterval(async () => {
      try {
        const { data } = await liveApi.getSourceStatus(id);
        // Update session source_status locally
        setSession((prev) => prev ? {
          ...prev,
          source_status: data.source_status,
          source_status_message: data.source_status_message,
        } : prev);

        // If source failed and session is still running, auto-stop
        if (data.source_status === "failed" && !stoppingRef.current) {
          handleStopSession();
        }
      } catch {}
    }, 3000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, session?.source_type, id]);

  // ── Handlers ──────────────────────────────────────────────────────

  /**
   * Unified start handler — works for all source types.
   */
  const handleStartSource = useCallback(async (sourceType, options = {}) => {
    setError(null);

    // Build source_config for backend
    const sourceConfig = {};
    if (sourceType === "rtsp" && options.rtsp_url) {
      sourceConfig.rtsp_url = options.rtsp_url;
      if (options.transport) sourceConfig.transport = options.transport;
    }

    if (isBrowserSource(sourceType)) {
      // Browser-captured source: get MediaStream first
      const stream = await source.startSource(sourceType, options);
      if (!stream) return;

      // Start session on backend (with source_type + config + optional match)
      try {
        const { data } = await liveApi.startSession(id, {
          source_type: sourceType,
          source_config: Object.keys(sourceConfig).length ? sourceConfig : undefined,
          match_id: matchId,
        });
        setSession(data);
      } catch (err) {
        source.stopSource();
        setError(err.response?.data?.detail || "Failed to start session.");
        return;
      }

      // Start recording & buffering
      masterRecorder.startRecording(stream);
      rollingBuffer.startBuffering(stream);
    } else {
      // Server-captured source (RTSP): backend handles everything
      try {
        const { data } = await liveApi.startSession(id, {
          source_type: sourceType,
          source_config: Object.keys(sourceConfig).length ? sourceConfig : undefined,
          match_id: matchId,
        });
        setSession(data);
        // Mark source active locally
        source.startRTSP(id);
      } catch (err) {
        setError(err.response?.data?.detail || "Failed to start session.");
        return;
      }
    }

    setForcePhase("running");
  }, [id, matchId, source, masterRecorder, rollingBuffer]);

  const handleStopSession = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;

    try {
      if (isBrowserSource(session?.source_type)) {
        // Browser source: stop recording, upload blob
        rollingBuffer.stopBuffering();
        const fullBlob = await masterRecorder.stopRecording();
        source.stopSource();
        await liveApi.stopSession(id, fullBlob);
      } else {
        // Server source: just tell backend to stop
        source.stopSource();
        await liveApi.stopSession(id);
      }

      // Refresh session and incidents
      const { data: freshSession } = await liveApi.getSession(id);
      setSession(freshSession);
      const { data: incs } = await liveApi.getSessionIncidents(id);
      manualTrigger.setIncidents(incs);

      manualTrigger.resumePollingForActive(incs);
      setForcePhase("review");

      // Show publish confirmation if session was public (not for referees)
      if (freshSession.visibility === "public" && user?.role_name !== "referee") {
        setShowPublishModal(true);
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to stop session.");
    } finally {
      stoppingRef.current = false;
    }
  }, [id, masterRecorder, rollingBuffer, source, manualTrigger, session?.source_type, user?.role_name]);

  const handlePublishConfirm = useCallback(async (publish) => {
    try {
      await liveApi.confirmPublish(id, publish);
    } catch {
      // Non-blocking — user can always publish later from match page
    }
    setShowPublishModal(false);
  }, [id]);

  const handleTrigger = useCallback(() => {
    if (!isPremium && !isOrgAdmin) { gate("Flag Incident"); return; }
    manualTrigger.trigger();
  }, [manualTrigger, isPremium, isOrgAdmin, gate]);

  const handleDeleteSession = useCallback(async () => {
    try {
      await liveApi.deleteSession(id);
      navigate("/app/live-mode");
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
      try {
        const { data: evts } = await liveApi.getSessionEvents(id);
        setEvents(evts);
      } catch {}
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleEventCreated = useCallback(async () => {
    try {
      const { data: evts } = await liveApi.getSessionEvents(id);
      setEvents(evts);
    } catch {}
  }, [id]);

  // ── Render ────────────────────────────────────────────────────────

  // Leave-warning dialog for in-app navigation
  const leaveDialog = showLeaveWarning && (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="mx-4 w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-6 shadow-2xl border border-slate-200 dark:border-slate-700">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-amber-600 dark:text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Leave live session?</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Your live session is still running</p>
          </div>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">
          Navigating away will <strong>end your live session</strong> and stop the recording. The session cannot be resumed once stopped.
        </p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={() => setShowLeaveWarning(false)}
            className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            Stay in Session
          </button>
          <button
            onClick={() => {
              setShowLeaveWarning(false);
              const dest = pendingNavRef.current;
              pendingNavRef.current = null;
              if (dest) {
                navigate(dest);
              } else {
                // Back button was pressed — go back past the guard entry
                navigate(-2);
              }
            }}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition"
          >
            Leave &amp; End Session
          </button>
        </div>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading session…</p>
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
          <span className="text-red-500 text-xl">!</span>
        </div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-1">Session Not Found</h3>
        <p className="text-sm text-red-500 dark:text-red-400 mb-6">{error}</p>
        <button
          onClick={() => navigate("/app/live-mode")}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-600 transition"
        >
          Back to Live Mode
        </button>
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
          events={events}
          onRefresh={handleRefresh}
          onDeleteSession={handleDeleteSession}
          onEventCreated={handleEventCreated}
        />
        {showPublishModal && (
          <PublishConfirmationModal
            session={session}
            onConfirm={handlePublishConfirm}
            onCancel={() => setShowPublishModal(false)}
          />
        )}
      </div>
    );
  }

  // LIVE CAPTURE
  if (phase === "running" && session) {
    return (
      <>
        {leaveDialog}
        <div className="mx-auto max-w-7xl px-4 py-6">
          <LiveCaptureView
          session={session}
          stream={source.stream}
          sourceType={session.source_type}
          incidents={manualTrigger.incidents}
          events={events}
          triggering={manualTrigger.triggering}
          triggerError={manualTrigger.triggerError}
          onTrigger={handleTrigger}
          onStop={handleStopSession}
          onRefresh={handleRefresh}
          onEventCreated={handleEventCreated}
          bufferedSeconds={rollingBuffer.bufferedSeconds}
          config={config}
          trimReview={trimReview}
          sourceStatus={session.source_status}
          isViewer={isViewer}
          videoRef={previewVideoRef}
        />
        </div>
        <SubscriptionGateModal {...gateModal} />
      </>
    );
  }

  // TEAM SETUP GATE → SOURCE SELECTION (session is "created")
  const setupStep = teamsReady ? 2 : 1;

  if (!teamsReady) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        {/* Step indicator */}
        <SetupStepIndicator currentStep={setupStep} sessionName={session?.name} />
        <TeamSetupStep session={session} onTeamsReady={handleTeamsReady} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {/* Step indicator */}
      <SetupStepIndicator currentStep={setupStep} sessionName={session?.name} />
      <LiveSourceSelector
        onStartSource={handleStartSource}
        enumerateVideoDevices={source.enumerateVideoDevices}
        error={error || source.error}
        loading={false}
      />
    </div>
  );
}

/* ── Setup Step Indicator ────────────────────────────────────────── */

function SetupStepIndicator({ currentStep, sessionName }) {
  const steps = [
    { num: 1, label: "Teams" },
    { num: 2, label: "Source" },
    { num: 3, label: "Live" },
  ];

  return (
    <div className="mb-8">
      {/* Session name */}
      {sessionName && (
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200 mb-5 text-center">
          {sessionName}
        </h2>
      )}
      {/* Steps */}
      <div className="flex items-center justify-center gap-2">
        {steps.map((step, i) => {
          const isDone = step.num < currentStep;
          const isCurrent = step.num === currentStep;
          return (
            <div key={step.num} className="flex items-center gap-2">
              <div className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                isCurrent
                  ? "bg-blue-600 text-white"
                  : isDone
                  ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400"
                  : "bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500"
              }`}>
                <span>{step.num}</span>
                <span>{step.label}</span>
              </div>
              {i < steps.length - 1 && (
                <div className={`w-8 h-px ${isDone ? "bg-emerald-300 dark:bg-emerald-700" : "bg-slate-200 dark:bg-slate-700"}`} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
