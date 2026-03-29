/**
 * TrimPreviewPlayer — video player for the trim context recording.
 *
 * Handles the WebM blob duration bug: MediaRecorder WebM blobs report
 * Infinity for video.duration until you seek past the end. We force
 * a seek to a large value, wait for the browser to resolve the real
 * duration, then seek back.
 *
 * Uses refs for trimStart/trimEnd so the timeupdate handler always reads
 * the latest values without needing to re-attach listeners.
 */
import { useRef, useEffect, useState, useCallback, forwardRef, useImperativeHandle } from "react";
import { Play, Pause, RotateCcw, Loader2 } from "lucide-react";

const TrimPreviewPlayer = forwardRef(function TrimPreviewPlayer(
  { src, trimStart, trimEnd, onDurationReady },
  ref,
) {
  const videoRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [metadataReady, setMetadataReady] = useState(false);

  // Keep trim values in refs so event handlers always see latest
  const trimStartRef = useRef(trimStart);
  const trimEndRef = useRef(trimEnd);
  trimStartRef.current = trimStart;
  trimEndRef.current = trimEnd;

  // Preview the currently selected trim range: seek to start, play until end
  const previewRange = useCallback(() => {
    const v = videoRef.current;
    if (!v || !metadataReady) return;
    const s = trimStartRef.current;
    if (s != null) v.currentTime = s;
    v.play();
    setPlaying(true);
  }, [metadataReady]);

  useImperativeHandle(ref, () => ({
    seekTo(seconds) {
      if (videoRef.current) {
        videoRef.current.currentTime = seconds;
      }
    },
    getDuration() {
      return duration;
    },
    previewRange,
  }));

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !metadataReady) return;
    if (v.paused) {
      // Always seek to trim start when starting playback
      const s = trimStartRef.current;
      if (s != null) v.currentTime = s;
      v.play();
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  }, [metadataReady]);

  // ── Main effect: attach listeners, resolve duration ──────────────
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !src) return;

    let cancelled = false;

    const finalizeDuration = (dur) => {
      if (cancelled) return;
      if (dur && isFinite(dur) && dur > 0) {
        setDuration(dur);
        setMetadataReady(true);
        onDurationReady?.(dur);
        // Seek to trim start if provided
        const s = trimStartRef.current;
        if (s != null && s > 0) {
          v.currentTime = s;
        }
      }
    };

    const onTimeUpdate = () => {
      if (cancelled) return;
      setCurrentTime(v.currentTime);
      // Auto-pause at trim end — reads from ref for latest value
      const end = trimEndRef.current;
      if (end != null && v.currentTime >= end && !v.paused) {
        v.pause();
        setPlaying(false);
      }
    };

    const onEnded = () => setPlaying(false);

    const onLoadedMetadata = () => {
      if (cancelled) return;
      if (isFinite(v.duration) && v.duration > 0) {
        finalizeDuration(v.duration);
      } else {
        // WebM blob case: duration is Infinity.
        const onSeeked = () => {
          v.removeEventListener("seeked", onSeeked);
          if (isFinite(v.duration) && v.duration > 0) {
            finalizeDuration(v.duration);
            const s = trimStartRef.current;
            v.currentTime = s != null && s > 0 ? s : 0;
          }
        };
        v.addEventListener("seeked", onSeeked);
        v.currentTime = 1e10;
      }
    };

    const onDurationChange = () => {
      if (cancelled) return;
      if (isFinite(v.duration) && v.duration > 0) {
        finalizeDuration(v.duration);
      }
    };

    v.addEventListener("loadedmetadata", onLoadedMetadata);
    v.addEventListener("durationchange", onDurationChange);
    v.addEventListener("timeupdate", onTimeUpdate);
    v.addEventListener("ended", onEnded);

    if (v.readyState >= 1) {
      onLoadedMetadata();
    }

    return () => {
      cancelled = true;
      v.removeEventListener("loadedmetadata", onLoadedMetadata);
      v.removeEventListener("durationchange", onDurationChange);
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("ended", onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  // When trim start changes while not playing, seek the video to show the frame
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !metadataReady || playing) return;
    if (trimStart != null) {
      v.currentTime = trimStart;
    }
  }, [trimStart, metadataReady, playing]);

  const fmt = (s) => {
    if (!s || !isFinite(s) || isNaN(s)) return "0:00";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, "0")}`;
  };

  const inTrimRange =
    trimStart != null &&
    trimEnd != null &&
    currentTime >= trimStart &&
    currentTime <= trimEnd;

  return (
    <div className="rounded-xl overflow-hidden bg-black relative">
      <video
        ref={videoRef}
        src={src}
        className="w-full aspect-video object-contain"
        preload="metadata"
        playsInline
      />

      {!metadataReady && src && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60">
          <Loader2 size={24} className="text-purple-400 animate-spin" />
        </div>
      )}

      {/* Playback controls overlay */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3 flex items-center gap-3">
        <button
          onClick={togglePlay}
          disabled={!metadataReady}
          className="rounded-full bg-white/20 p-1.5 hover:bg-white/30 transition disabled:opacity-40"
          title={playing ? "Pause" : "Play from trim start"}
        >
          {playing ? <Pause size={14} className="text-white" /> : <Play size={14} className="text-white" />}
        </button>
        <button
          onClick={previewRange}
          disabled={!metadataReady || trimStart == null}
          className="rounded-full bg-purple-600/40 p-1.5 hover:bg-purple-600/60 transition disabled:opacity-40"
          title="Preview selected range"
        >
          <RotateCcw size={14} className="text-purple-200" />
        </button>
        <span className="text-xs font-mono text-white/80">
          {fmt(currentTime)} / {fmt(duration)}
        </span>
        {inTrimRange && (
          <span className="ml-auto rounded-full bg-purple-600/60 px-2 py-0.5 text-[10px] font-medium text-purple-200">
            In Trim Range
          </span>
        )}
      </div>
    </div>
  );
});

export default TrimPreviewPlayer;
