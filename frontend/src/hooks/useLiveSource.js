/**
 * useLiveSource — manages getDisplayMedia screen capture.
 */
import { useState, useRef, useCallback } from "react";

export default function useLiveSource() {
  const [stream, setStream] = useState(null);
  const [error, setError] = useState(null);
  const [active, setActive] = useState(false);
  const streamRef = useRef(null);

  const startScreenShare = useCallback(async () => {
    setError(null);
    try {
      const mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      });

      // Detect external stop (user clicks "Stop sharing" in browser chrome)
      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => {
          setStream(null);
          setActive(false);
          streamRef.current = null;
        });
      }

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setActive(true);
      return mediaStream;
    } catch (err) {
      if (err.name === "NotAllowedError") {
        setError("Screen share permission was denied.");
      } else {
        setError(err.message || "Failed to start screen share.");
      }
      return null;
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setStream(null);
    setActive(false);
  }, []);

  return { stream, active, error, startScreenShare, stopScreenShare };
}
