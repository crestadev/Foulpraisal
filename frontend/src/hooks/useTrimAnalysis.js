/**
 * useTrimAnalysis — handles API calls for trim analyze and save.
 */
import { useState, useCallback } from "react";
import * as liveApi from "../api/live";

export default function useTrimAnalysis({ sessionId }) {
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const analyze = useCallback(
    async (trimStart, trimEnd, contextStart = 0, recordingSnapshot = null) => {
      if (analyzing || !sessionId) return;
      setAnalyzing(true);
      setError(null);
      setResult(null);

      try {
        const { data } = await liveApi.analyzeTrim(
          sessionId,
          trimStart,
          trimEnd,
          contextStart,
          recordingSnapshot,
        );
        setResult(data);
        return data;
      } catch (err) {
        const msg =
          err.response?.data?.detail ||
          err.response?.data?.non_field_errors?.[0] ||
          "Trim analysis failed.";
        setError(msg);
        return null;
      } finally {
        setAnalyzing(false);
      }
    },
    [analyzing, sessionId],
  );

  const save = useCallback(
    async (analysisResult, triggerReason = "", contextStart = 0) => {
      if (saving || !sessionId || !analysisResult) return null;
      setSaving(true);
      setError(null);

      try {
        const { data } = await liveApi.saveTrimAsIncident(sessionId, {
          trim_start: analysisResult.trim_start,
          trim_end: analysisResult.trim_end,
          context_start: contextStart,
          temp_clip_path: analysisResult.temp_clip_path,
          ai_score: analysisResult.ai_score,
          ai_label: analysisResult.ai_label,
          ai_metadata: analysisResult.ai_metadata,
          trigger_reason: triggerReason,
        });
        return data;
      } catch (err) {
        const msg =
          err.response?.data?.detail || "Failed to save trim as incident.";
        setError(msg);
        return null;
      } finally {
        setSaving(false);
      }
    },
    [saving, sessionId],
  );

  const cleanup = useCallback(async () => {
    if (!sessionId) return;
    try {
      await liveApi.cleanupTrimReview(sessionId);
    } catch {
      // Cleanup failure is non-critical
    }
  }, [sessionId]);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return {
    analyzing,
    saving,
    result,
    error,
    analyze,
    save,
    cleanup,
    reset,
  };
}
