/**
 * useLiveSource — unified source management for all capture types.
 *
 * Browser sources (screen, camera, virtual_camera, file_live):
 *   Managed via getUserMedia / getDisplayMedia / file input.
 *   Returns a MediaStream for preview + recording.
 *
 * Server sources (rtsp):
 *   No browser MediaStream — server handles capture.
 *   Preview comes from polling source status.
 */
import { useState, useRef, useCallback } from "react";
import { SOURCE_TYPES, isBrowserSource } from "../utils/live/sourceConfig";
import * as liveApi from "../api/live";

export default function useLiveSource() {
  const [stream, setStream] = useState(null);
  const [error, setError] = useState(null);
  const [active, setActive] = useState(false);
  const [sourceType, setSourceType] = useState(null);
  const [sourceStatus, setSourceStatus] = useState("inactive"); // for server sources
  const streamRef = useRef(null);
  const fileVideoRef = useRef(null);

  // ── Cleanup helper ──────────────────────────────────────────────────
  const _cleanup = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (fileVideoRef.current) {
      fileVideoRef.current.pause();
      fileVideoRef.current.src = "";
      fileVideoRef.current = null;
    }
    setStream(null);
    setActive(false);
    setSourceStatus("inactive");
  }, []);

  // ── Track ended handler (shared for screen/camera/virtual) ────────
  const _onTrackEnded = useCallback(() => {
    setStream(null);
    setActive(false);
    streamRef.current = null;
  }, []);

  // ── Screen share ──────────────────────────────────────────────────
  const startScreenShare = useCallback(async () => {
    setError(null);
    setSourceType(SOURCE_TYPES.SCREEN);
    try {
      const mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      });
      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", _onTrackEnded);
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
  }, [_onTrackEnded]);

  // ── Camera / Webcam ───────────────────────────────────────────────
  const startCamera = useCallback(async (deviceId = "") => {
    setError(null);
    setSourceType(SOURCE_TYPES.CAMERA);
    try {
      const constraints = {
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      };
      if (deviceId) {
        constraints.video.deviceId = { exact: deviceId };
      }
      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", _onTrackEnded);
      }
      streamRef.current = mediaStream;
      setStream(mediaStream);
      setActive(true);
      return mediaStream;
    } catch (err) {
      if (err.name === "NotAllowedError") {
        setError("Camera permission was denied.");
      } else if (err.name === "NotFoundError") {
        setError("No camera found. Check device connections.");
      } else {
        setError(err.message || "Failed to start camera.");
      }
      return null;
    }
  }, [_onTrackEnded]);

  // ── Virtual Camera (OBS/vMix — uses getUserMedia like a regular camera) ──
  const startVirtualCamera = useCallback(async (deviceId = "") => {
    setError(null);
    setSourceType(SOURCE_TYPES.VIRTUAL_CAMERA);
    try {
      const constraints = {
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      };
      if (deviceId) {
        constraints.video.deviceId = { exact: deviceId };
      }
      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      const videoTrack = mediaStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", _onTrackEnded);
      }
      streamRef.current = mediaStream;
      setStream(mediaStream);
      setActive(true);
      return mediaStream;
    } catch (err) {
      if (err.name === "NotAllowedError") {
        setError("Camera permission was denied.");
      } else if (err.name === "NotFoundError") {
        setError("No virtual camera found. Make sure OBS/vMix is running with Virtual Camera enabled.");
      } else {
        setError(err.message || "Failed to start virtual camera.");
      }
      return null;
    }
  }, [_onTrackEnded]);

  // ── File Playback (play video file as a "live" source) ────────────
  const startFilePlayback = useCallback(async (file) => {
    setError(null);
    setSourceType(SOURCE_TYPES.FILE_LIVE);
    try {
      if (!file) {
        setError("No file selected.");
        return null;
      }

      // Create a hidden video element to play the file
      const videoEl = document.createElement("video");
      videoEl.src = URL.createObjectURL(file);
      videoEl.muted = true;
      videoEl.loop = false;

      await new Promise((resolve, reject) => {
        videoEl.onloadedmetadata = resolve;
        videoEl.onerror = () => reject(new Error("Failed to load video file."));
      });

      await videoEl.play();

      // Capture the video element's output as a MediaStream
      const mediaStream = videoEl.captureStream ? videoEl.captureStream() : videoEl.mozCaptureStream();
      if (!mediaStream) {
        setError("Browser does not support captureStream for file playback.");
        return null;
      }

      // Detect file end → stop
      videoEl.addEventListener("ended", () => {
        _onTrackEnded();
      });

      fileVideoRef.current = videoEl;
      streamRef.current = mediaStream;
      setStream(mediaStream);
      setActive(true);
      return mediaStream;
    } catch (err) {
      setError(err.message || "Failed to start file playback.");
      return null;
    }
  }, [_onTrackEnded]);

  // ── RTSP (server-side — no browser stream) ────────────────────────
  const startRTSP = useCallback(async (sessionId) => {
    setError(null);
    setSourceType(SOURCE_TYPES.RTSP);
    try {
      // RTSP is started via the backend session start endpoint.
      // Here we just mark active and begin polling source status.
      setActive(true);
      setSourceStatus("connecting");
      return null; // No browser MediaStream for RTSP
    } catch (err) {
      setError(err.message || "Failed to start RTSP source.");
      return null;
    }
  }, []);

  // ── Unified start ─────────────────────────────────────────────────
  const startSource = useCallback(async (type, options = {}) => {
    switch (type) {
      case SOURCE_TYPES.SCREEN:
        return startScreenShare();
      case SOURCE_TYPES.CAMERA:
        return startCamera(options.device_id || options.deviceId);
      case SOURCE_TYPES.VIRTUAL_CAMERA:
        return startVirtualCamera(options.device_id || options.deviceId);
      case SOURCE_TYPES.FILE_LIVE:
        return startFilePlayback(options.file);
      case SOURCE_TYPES.RTSP:
        return startRTSP(options.sessionId);
      default:
        setError(`Unknown source type: ${type}`);
        return null;
    }
  }, [startScreenShare, startCamera, startVirtualCamera, startFilePlayback, startRTSP]);

  // ── Unified stop ──────────────────────────────────────────────────
  const stopSource = useCallback(() => {
    _cleanup();
  }, [_cleanup]);

  // ── Enumerate camera devices ──────────────────────────────────────
  const enumerateVideoDevices = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === "videoinput")
        .map((d) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${d.deviceId.slice(0, 8)}`,
        }));
    } catch {
      return [];
    }
  }, []);

  return {
    // State
    stream,
    active,
    error,
    sourceType,
    sourceStatus,

    // Unified interface
    startSource,
    stopSource,
    enumerateVideoDevices,

    // Direct methods (for backward compat + specific use)
    startScreenShare,
    stopScreenShare: _cleanup,
    startCamera,
    startVirtualCamera,
    startFilePlayback,
    startRTSP,
  };
}
