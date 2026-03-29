/**
 * useTrimReview — top-level orchestrator for the trim review feature.
 * Manages modal state, context loading, and coordinates selection + analysis.
 */
import { useState, useCallback, useRef } from "react";
import useTrimSelection from "./useTrimSelection";
import useTrimAnalysis from "./useTrimAnalysis";
import * as liveApi from "../api/live";

export default function useTrimReview({ sessionId, config, masterRecorder, onIncidentCreated }) {
  const [open, setOpen] = useState(false);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextInfo, setContextInfo] = useState(null);
  const [contextError, setContextError] = useState(null);
  const [contextVideoUrl, setContextVideoUrl] = useState(null);
  const contextStartRef = useRef(0);
  // Refs to avoid stale closures in handleDurationReady
  const contextInfoRef = useRef(null);
  const defaultsSetRef = useRef(false);

  const selection = useTrimSelection({ config });
  const analysis = useTrimAnalysis({ sessionId });

  const openModal = useCallback(async (anchorOffset = null) => {
    setOpen(true);
    setContextLoading(true);
    setContextError(null);
    setContextInfo(null);
    setContextVideoUrl(null);
    contextStartRef.current = 0;
    contextInfoRef.current = null;
    defaultsSetRef.current = false;
    selection.reset();
    analysis.reset();

    try {
      const { data } = await liveApi.getTrimContext(sessionId, anchorOffset);
      setContextInfo(data);
      contextInfoRef.current = data;

      if (data.source === "live") {
        // Live mode: get recording snapshot for preview.
        // Real duration comes from player's onDurationReady callback.
        contextStartRef.current = 0;
        const snapshot = masterRecorder?.getRecordingSnapshot?.();
        if (snapshot && snapshot.size > 0) {
          const url = URL.createObjectURL(snapshot);
          setContextVideoUrl(url);
          // Don't set defaults yet — wait for player to report real duration
        } else {
          setContextError("No recording data available yet.");
        }
      } else {
        // Post-live: backend provides full context info.
        // Duration will come from player's onDurationReady callback.
        // But store backend defaults so handleDurationReady can use them.
        contextStartRef.current = data.context_start || 0;
        setContextVideoUrl("__use_session_recording__");
        // Don't set defaults here — wait for player to confirm real duration
      }
    } catch (err) {
      setContextError(
        err.response?.data?.detail || "Failed to load trim context."
      );
    } finally {
      setContextLoading(false);
    }
  }, [sessionId, masterRecorder, selection, analysis]);

  // Called by TrimPreviewPlayer when actual video duration is known.
  // Uses refs to avoid stale closure issues.
  const handleDurationReady = useCallback((realDuration) => {
    if (!realDuration || realDuration <= 0 || defaultsSetRef.current) return;
    defaultsSetRef.current = true;

    const info = contextInfoRef.current;
    const defaultDur = config?.trim_default_seconds ?? 10;

    if (info?.source === "live") {
      // Live mode: compute defaults from anchor or end of recording
      selection.setContextDuration(realDuration);
      const anchorOff = info.anchor_offset;
      if (anchorOff != null && anchorOff <= realDuration) {
        const postBuf = 2;
        const defEnd = Math.min(anchorOff + postBuf, realDuration);
        const defStart = Math.max(0, defEnd - defaultDur);
        selection.setDefaults(realDuration, defStart, defEnd);
      } else {
        selection.setDefaults(realDuration, null, null);
      }
    } else {
      // Post-live: use backend defaults if available, real duration from player
      const ctxDur = info?.context_duration_seconds || realDuration;
      selection.setContextDuration(ctxDur);
      if (info?.default_trim_start != null && info?.default_trim_end != null) {
        selection.setDefaults(ctxDur, info.default_trim_start, info.default_trim_end);
      } else {
        selection.setDefaults(ctxDur, null, null);
      }
    }
  }, [selection, config]);

  const closeModal = useCallback(() => {
    // Clean up blob URL
    if (contextVideoUrl && contextVideoUrl !== "__use_session_recording__") {
      URL.revokeObjectURL(contextVideoUrl);
    }
    // Clean up temp files on backend
    analysis.cleanup();
    // Reset all state
    setOpen(false);
    setContextInfo(null);
    setContextVideoUrl(null);
    setContextError(null);
    contextStartRef.current = 0;
    contextInfoRef.current = null;
    defaultsSetRef.current = false;
    selection.reset();
    analysis.reset();
  }, [contextVideoUrl, analysis, selection]);

  const runAnalysis = useCallback(async () => {
    if (!selection.isValid) return;

    // For live mode, include the recording snapshot
    let snapshot = null;
    if (contextInfoRef.current?.source === "live") {
      snapshot = masterRecorder?.getRecordingSnapshot?.();
    }

    return await analysis.analyze(
      selection.trimStart,
      selection.trimEnd,
      contextStartRef.current,
      snapshot,
    );
  }, [selection, masterRecorder, analysis]);

  const saveAsIncident = useCallback(
    async (triggerReason = "") => {
      if (!analysis.result) return null;
      const incident = await analysis.save(
        analysis.result,
        triggerReason,
        contextStartRef.current,
      );
      if (incident) {
        onIncidentCreated?.(incident);
      }
      return incident;
    },
    [analysis, onIncidentCreated],
  );

  return {
    // Modal state
    open,
    openModal,
    closeModal,
    // Context
    contextLoading,
    contextInfo,
    contextError,
    contextVideoUrl,
    // Duration callback for player
    handleDurationReady,
    // Selection (pass-through)
    selection,
    // Analysis (pass-through)
    analysis,
    // Actions
    runAnalysis,
    saveAsIncident,
  };
}
