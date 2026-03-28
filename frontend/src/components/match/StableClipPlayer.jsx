import { useRef, useEffect, useCallback, useState, memo, forwardRef, useImperativeHandle } from "react";
import { Loader2, AlertTriangle } from "lucide-react";

/**
 * StableClipPlayer — flicker-free segmented video playback for foul review.
 *
 * Design invariants:
 *  1. A single <video> element that is NEVER unmounted or re-keyed.
 *  2. Seek happens exactly once per incident switch, gated by loadedmetadata / readyState.
 *  3. Playback stops at endTime via a `timeupdate` listener — no React state for time tracking.
 *  4. All mutable playback bookkeeping lives in useRef (no re-renders during playback).
 *  5. An incidentId generation counter prevents stale effects from controlling playback
 *     when the user clicks a new incident before the previous one finishes loading.
 *  6. React.memo with a custom comparator prevents parent re-renders from touching the DOM.
 *  7. forwardRef + useImperativeHandle expose a clean `reSeek()` method — no DOM hacks.
 */

/** Status shown to the user — the only piece of React state in this component. */
const STATUS = { IDLE: "idle", LOADING: "loading", PLAYING: "playing", PAUSED: "paused", ERROR: "error" };

const StableClipPlayer = memo(forwardRef(function StableClipPlayer(
  { videoUrl, startTime, endTime, incidentId, maxHeight = 340, onSourceError },
  ref,
) {
  /* ── Refs (mutable, no re-renders) ── */
  const videoRef = useRef(null);
  const genRef = useRef(0);              // monotonic generation counter
  const seekedRef = useRef(false);       // true once we've seeked for current generation
  const timeupdateRef = useRef(null);    // current timeupdate handler for cleanup

  /* ── Sole piece of React state — drives the loading/error overlay ── */
  const [status, setStatus] = useState(STATUS.LOADING);

  /* ── Cleanup helper: remove previous timeupdate listener ── */
  const detachTimeUpdate = useCallback(() => {
    const v = videoRef.current;
    if (timeupdateRef.current && v) {
      v.removeEventListener("timeupdate", timeupdateRef.current);
    }
    timeupdateRef.current = null;
  }, []);

  /* ── Core: seek to startTime, attach endTime guard, play ── */
  const activateClip = useCallback((gen) => {
    const v = videoRef.current;
    if (!v || seekedRef.current || gen !== genRef.current) return;
    seekedRef.current = true;

    // Seek
    v.currentTime = startTime;

    // Attach end-time guard via timeupdate (event-driven, not polling)
    detachTimeUpdate();
    if (endTime != null && endTime > startTime) {
      const handler = () => {
        if (genRef.current !== gen) { detachTimeUpdate(); return; }
        if (v.currentTime >= endTime) {
          v.pause();
          v.currentTime = endTime;
          detachTimeUpdate();
          setStatus(STATUS.PAUSED);
        }
      };
      v.addEventListener("timeupdate", handler);
      timeupdateRef.current = handler;
    }

    // Wait for canplay before calling play() to avoid black frames
    const tryPlay = () => {
      if (genRef.current !== gen) return; // stale — a newer incident arrived
      if (v.readyState >= 3) {
        v.play().then(() => {
          if (genRef.current === gen) setStatus(STATUS.PLAYING);
        }).catch(() => {});
      } else {
        v.addEventListener("canplay", function onCanPlay() {
          v.removeEventListener("canplay", onCanPlay);
          if (genRef.current !== gen) return;
          v.play().then(() => {
            if (genRef.current === gen) setStatus(STATUS.PLAYING);
          }).catch(() => {});
        });
      }
    };
    tryPlay();
  }, [startTime, endTime, detachTimeUpdate]);

  /* ── Imperative handle for parent (re-seek button) ── */
  useImperativeHandle(ref, () => ({
    reSeek() {
      seekedRef.current = false;
      activateClip(genRef.current);
    },
  }), [activateClip]);

  /* ── Effect: react to prop changes (new incident or new URL) ── */
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;

    // Bump generation — any in-flight callbacks from older generations become no-ops
    genRef.current += 1;
    const gen = genRef.current;
    seekedRef.current = false;
    detachTimeUpdate();
    setStatus(STATUS.LOADING);

    const currentSrc = v.currentSrc || v.src || "";
    // Normalise for comparison — browser may resolve relative to absolute
    const urlsMatch = currentSrc && (
      currentSrc === videoUrl ||
      currentSrc.endsWith(videoUrl) ||
      videoUrl.endsWith(new URL(currentSrc, window.location.href).pathname)
    );

    if (!urlsMatch) {
      // New source file — set src, trigger load → loadedmetadata → activateClip
      v.pause();
      v.src = videoUrl;
      v.load();
    } else {
      // Same file, different time range — seek immediately if metadata ready
      if (v.readyState >= 1) {
        activateClip(gen);
      }
      // else: loadedmetadata will fire and trigger activateClip
    }

    return () => {
      // Strict Mode cleanup: detach listener so the re-run starts clean
      detachTimeUpdate();
    };
  }, [videoUrl, startTime, endTime, incidentId, activateClip, detachTimeUpdate]);

  /* ── loadedmetadata handler (JSX, synchronous attachment) ── */
  const handleMetadataLoaded = useCallback(() => {
    activateClip(genRef.current);
  }, [activateClip]);

  /* ── Error handler — notify parent so it can switch source ── */
  const handleError = useCallback(() => {
    if (genRef.current > 0) {
      setStatus(STATUS.ERROR);
      if (onSourceError) onSourceError();
    }
  }, [onSourceError]);

  if (!videoUrl) return null;

  return (
    <div className="relative w-full" style={{ maxHeight, background: "#000" }}>
      <video
        ref={videoRef}
        controls
        preload="auto"
        playsInline
        className="w-full"
        style={{ maxHeight, objectFit: "contain", background: "#000", display: "block" }}
        onLoadedMetadata={handleMetadataLoaded}
        onError={handleError}
        onPlay={() => setStatus(STATUS.PLAYING)}
        onPause={() => {
          if (genRef.current > 0 && status !== STATUS.LOADING) setStatus(STATUS.PAUSED);
        }}
      />
      {/* Loading overlay */}
      {status === STATUS.LOADING && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-10 pointer-events-none">
          <Loader2 size={28} className="animate-spin text-white/70" />
        </div>
      )}
      {/* Error overlay */}
      {status === STATUS.ERROR && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 z-10">
          <AlertTriangle size={24} className="text-red-400" />
          <p className="text-xs text-red-300">Video failed to load</p>
        </div>
      )}
    </div>
  );
}), /* memo comparator */ (prev, next) =>
  prev.videoUrl === next.videoUrl &&
  prev.startTime === next.startTime &&
  prev.endTime === next.endTime &&
  prev.incidentId === next.incidentId &&
  prev.maxHeight === next.maxHeight
);

export default StableClipPlayer;
