/**
 * useManualTrigger — orchestrates the manual trigger flow:
 *  1. Create incident on backend
 *  2. Wait for post-trigger seconds (so master recorder captures post-trigger content)
 *  3. Snapshot the master recorder's accumulated chunks (valid WebM)
 *  4. Upload recording snapshot to backend
 *  5. Poll for processing progress
 */
import { useState, useCallback, useRef } from "react";
import * as liveApi from "../api/live";

export default function useManualTrigger({ sessionId, masterRecorder, config }) {
  const [triggering, setTriggering] = useState(false);
  const [triggerError, setTriggerError] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const pollingRef = useRef({});

  const trigger = useCallback(
    async (reason = "") => {
      if (triggering || !sessionId) return;
      setTriggering(true);
      setTriggerError(null);

      try {
        // 1. Create incident on backend
        console.log("[ManualTrigger] POST manual-trigger", { sessionId, trigger_reason: reason });
        const { data: incident } = await liveApi.manualTrigger(sessionId, {
          trigger_reason: reason,
        });
        console.log("[ManualTrigger] Incident created:", incident.id);

        // Add to local list immediately
        setIncidents((prev) => [...prev, incident]);

        // 2. Wait for post-trigger content to be captured by master recorder
        const postSeconds = config?.post_trigger_seconds ?? 2;
        const waitMs = (postSeconds + 1) * 1000; // +1s buffer for timeslice alignment
        console.log("[ManualTrigger] Waiting", waitMs, "ms for post-trigger content");
        await new Promise((resolve) => setTimeout(resolve, waitMs));

        // 3. Snapshot the master recorder (all accumulated chunks = valid WebM)
        const snapshot = masterRecorder?.getRecordingSnapshot?.();
        if (snapshot && snapshot.size > 0) {
          console.log("[ManualTrigger] Recording snapshot:", (snapshot.size / 1024).toFixed(0), "KB");
          await liveApi.uploadRecordingSnapshot(incident.id, snapshot);
          console.log("[ManualTrigger] Snapshot uploaded for incident", incident.id);
        } else {
          console.warn("[ManualTrigger] No recording snapshot available");
        }

        // 4. Start polling for progress
        _startPolling(incident.id);
      } catch (err) {
        // Extract real error from backend response
        const resp = err.response;
        let message = "Failed to flag incident.";
        if (resp?.data) {
          if (typeof resp.data === "string") {
            message = resp.data;
          } else if (resp.data.detail) {
            message = resp.data.detail;
          } else {
            const parts = Object.entries(resp.data)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
              .join("; ");
            if (parts) message = parts;
          }
        } else if (err.message) {
          message = err.message;
        }
        console.error("[ManualTrigger] Failed:", resp?.status, message, resp?.data);
        setTriggerError(message);
      } finally {
        setTriggering(false);
      }
    },
    [triggering, sessionId, masterRecorder, config]
  );

  const _startPolling = (incidentId) => {
    const interval = setInterval(async () => {
      try {
        const { data } = await liveApi.getIncident(incidentId);
        setIncidents((prev) =>
          prev.map((inc) => (inc.id === incidentId ? data : inc))
        );
        // Stop polling once done
        if (
          ["ready_for_review", "reviewed", "dismissed", "failed"].includes(
            data.status
          )
        ) {
          clearInterval(interval);
          delete pollingRef.current[incidentId];
        }
      } catch {
        clearInterval(interval);
        delete pollingRef.current[incidentId];
      }
    }, 1500);
    pollingRef.current[incidentId] = interval;
  };

  const refreshIncidents = useCallback(async () => {
    if (!sessionId) return;
    try {
      const { data } = await liveApi.getSessionIncidents(sessionId);
      setIncidents(data);
    } catch (err) {
      console.error("Failed to refresh incidents:", err);
    }
  }, [sessionId]);

  const stopAllPolling = useCallback(() => {
    Object.values(pollingRef.current).forEach(clearInterval);
    pollingRef.current = {};
  }, []);

  const resumePollingForActive = useCallback((incidentList) => {
    const terminal = ["ready_for_review", "reviewed", "dismissed", "failed"];
    (incidentList || []).forEach((inc) => {
      if (!terminal.includes(inc.status) && !pollingRef.current[inc.id]) {
        _startPolling(inc.id);
      }
    });
  }, []);

  return {
    triggering,
    triggerError,
    setTriggerError,
    incidents,
    setIncidents,
    trigger,
    refreshIncidents,
    stopAllPolling,
    resumePollingForActive,
  };
}
