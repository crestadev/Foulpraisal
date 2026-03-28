/**
 * useLiveRecorder — manages the master (full-session) recording.
 * FIX: preserves the blob when MediaRecorder auto-stops (e.g. track ended externally).
 */
import { useState, useRef, useCallback } from "react";

export default function useLiveRecorder() {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const autoBlobRef = useRef(null);
  const mimeRef = useRef("video/webm");

  const startRecording = useCallback((stream) => {
    if (!stream) return;

    chunksRef.current = [];
    autoBlobRef.current = null;
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    mimeRef.current = mimeType;

    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data);
      }
    };
    // When recorder stops (auto or manual), build blob and store it
    recorder.onstop = () => {
      if (chunksRef.current.length > 0 && !autoBlobRef.current) {
        autoBlobRef.current = new Blob(chunksRef.current, { type: mimeRef.current });
      }
      setRecording(false);
    };
    recorder.start(1000); // 1-second timeslice
    recorderRef.current = recorder;
    setRecording(true);
  }, []);

  const stopRecording = useCallback(() => {
    return new Promise((resolve) => {
      const recorder = recorderRef.current;

      // Recorder already inactive (auto-stop from track end) — return stored blob
      if (!recorder || recorder.state === "inactive") {
        const blob = autoBlobRef.current;
        autoBlobRef.current = null;
        chunksRef.current = [];
        recorderRef.current = null;
        setRecording(false);
        resolve(blob);
        return;
      }

      // Active recorder — override onstop to resolve with blob
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeRef.current });
        chunksRef.current = [];
        autoBlobRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        resolve(blob);
      };
      recorder.stop();
    });
  }, []);

  /**
   * Return a snapshot Blob of the recording so far (without stopping).
   * All chunks come from one continuous MediaRecorder, so the result is
   * a valid WebM file that ffmpeg can seek into.
   */
  const getRecordingSnapshot = useCallback(() => {
    if (chunksRef.current.length === 0) return null;
    return new Blob(chunksRef.current, { type: mimeRef.current });
  }, []);

  return { recording, startRecording, stopRecording, getRecordingSnapshot };
}
