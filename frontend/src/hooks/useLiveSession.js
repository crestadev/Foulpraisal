/**
 * useLiveSession — orchestrates session lifecycle: create, start, stop.
 */
import { useState, useCallback, useRef, useEffect } from "react";
import * as liveApi from "../api/live";

export default function useLiveSession() {
  const [session, setSession] = useState(null);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Load config on mount
  useEffect(() => {
    liveApi
      .getConfig()
      .then(({ data }) => setConfig(data))
      .catch(() => {});
  }, []);

  const createSession = useCallback(async (sourceType = "screen") => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await liveApi.createSession({ source_type: sourceType });
      setSession(data);
      return data;
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to create session.");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const startSession = useCallback(async (sessionId) => {
    setError(null);
    try {
      const { data } = await liveApi.startSession(sessionId);
      setSession(data);
      return data;
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to start session.");
      return null;
    }
  }, []);

  const stopSession = useCallback(async (sessionId, fullRecordingBlob = null) => {
    setError(null);
    try {
      const { data } = await liveApi.stopSession(sessionId, fullRecordingBlob);
      setSession(data);
      return data;
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to stop session.");
      return null;
    }
  }, []);

  const refreshSession = useCallback(async (sessionId) => {
    try {
      const { data } = await liveApi.getSession(sessionId);
      setSession(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  const deleteSessionFull = useCallback(async (sessionId) => {
    try {
      await liveApi.deleteSession(sessionId);
      setSession(null);
      return true;
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to delete session.");
      return false;
    }
  }, []);

  return {
    session,
    setSession,
    config,
    loading,
    error,
    setError,
    createSession,
    startSession,
    stopSession,
    refreshSession,
    deleteSessionFull,
  };
}
