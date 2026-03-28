/**
 * useRollingBuffer — maintains a ring buffer of recent segments for incident capture.
 * Exposes real-time `bufferedSeconds` so the UI can display honest buffer status.
 */
import { useState, useRef, useCallback, useEffect } from "react";

const SEGMENT_DURATION_MS = 2000; // 2-second segments
const SEGMENT_SECONDS = SEGMENT_DURATION_MS / 1000;

export default function useRollingBuffer(bufferSeconds = 12) {
  const [buffering, setBuffering] = useState(false);
  const [bufferedSeconds, setBufferedSeconds] = useState(0);
  const recorderRef = useRef(null);
  const segmentsRef = useRef([]);
  // The first MediaRecorder blob contains the WebM EBML header + track info.
  // Subsequent blobs are raw clusters with no header. If the ring buffer evicts
  // blob 0, all remaining blobs become unreadable. We preserve it here.
  const initBlobRef = useRef(null);
  const maxSegments = Math.ceil(bufferSeconds / SEGMENT_SECONDS);

  const startBuffering = useCallback((stream) => {
    if (!stream) return;
    segmentsRef.current = [];
    initBlobRef.current = null;
    setBufferedSeconds(0);

    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";

    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        // Save the very first blob — it has the WebM header
        if (!initBlobRef.current) {
          initBlobRef.current = e.data;
        }
        segmentsRef.current.push({
          blob: e.data,
          timestamp: Date.now(),
        });
        // Keep ring buffer bounded
        while (segmentsRef.current.length > maxSegments) {
          segmentsRef.current.shift();
        }
        // Update buffered seconds for UI
        setBufferedSeconds(segmentsRef.current.length * SEGMENT_SECONDS);
      }
    };
    recorder.start(SEGMENT_DURATION_MS);
    recorderRef.current = recorder;
    setBuffering(true);
  }, [maxSegments]);

  const stopBuffering = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    recorderRef.current = null;
    setBuffering(false);
    setBufferedSeconds(0);
  }, []);

  const capturePreTriggerSegments = useCallback(() => {
    // Return a snapshot of the current buffer (pre-trigger segments).
    // Prepend the init blob (WebM header) if it was already evicted from the
    // ring buffer, so the resulting byte stream is a valid WebM file.
    const blobs = segmentsRef.current.map((s) => s.blob);
    if (
      initBlobRef.current &&
      blobs.length > 0 &&
      blobs[0] !== initBlobRef.current
    ) {
      return [initBlobRef.current, ...blobs];
    }
    return blobs;
  }, []);

  const capturePostTriggerSegments = useCallback((postSeconds) => {
    // Continue recording for postSeconds and return those segments
    return new Promise((resolve) => {
      const postSegments = [];
      const recorder = recorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        resolve([]);
        return;
      }

      const neededSegments = Math.ceil(postSeconds / SEGMENT_SECONDS);
      let collected = 0;

      const origHandler = recorder.ondataavailable;
      recorder.ondataavailable = (e) => {
        // Still feed the ring buffer
        if (origHandler) origHandler(e);

        if (e.data && e.data.size > 0) {
          postSegments.push(e.data);
          collected++;
          if (collected >= neededSegments) {
            recorder.ondataavailable = origHandler;
            resolve(postSegments);
          }
        }
      };

      // Safety timeout
      setTimeout(() => {
        recorder.ondataavailable = origHandler;
        resolve(postSegments);
      }, (postSeconds + 1) * 1000);
    });
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
    };
  }, []);

  return {
    buffering,
    bufferedSeconds,
    startBuffering,
    stopBuffering,
    capturePreTriggerSegments,
    capturePostTriggerSegments,
  };
}
