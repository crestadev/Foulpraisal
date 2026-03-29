/**
 * TrimTimeline — interactive timeline bar for selecting trim start/end.
 * Drag handles to set trim range. Shows visual context bar.
 */
import { useRef, useState, useCallback, useEffect } from "react";

export default function TrimTimeline({
  contextDuration,
  trimStart,
  trimEnd,
  onTrimStartChange,
  onTrimEndChange,
  minDuration = 3,
  maxDuration = 20,
}) {
  const barRef = useRef(null);
  const [dragging, setDragging] = useState(null); // "start" | "end" | null

  const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

  const getOffsetFromEvent = useCallback(
    (e) => {
      if (!barRef.current || !contextDuration) return 0;
      const rect = barRef.current.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const pct = clamp((clientX - rect.left) / rect.width, 0, 1);
      return parseFloat((pct * contextDuration).toFixed(1));
    },
    [contextDuration],
  );

  const handlePointerDown = useCallback(
    (handle) => (e) => {
      e.preventDefault();
      setDragging(handle);
    },
    [],
  );

  const handlePointerMove = useCallback(
    (e) => {
      if (!dragging) return;
      const offset = getOffsetFromEvent(e);
      if (dragging === "start") {
        const maxStart = (trimEnd ?? contextDuration) - minDuration;
        onTrimStartChange(clamp(offset, 0, Math.max(0, maxStart)));
      } else {
        const minEnd = (trimStart ?? 0) + minDuration;
        onTrimEndChange(clamp(offset, minEnd, contextDuration));
      }
    },
    [dragging, getOffsetFromEvent, trimStart, trimEnd, contextDuration, minDuration, onTrimStartChange, onTrimEndChange],
  );

  const handlePointerUp = useCallback(() => {
    setDragging(null);
  }, []);

  useEffect(() => {
    if (dragging) {
      window.addEventListener("mousemove", handlePointerMove);
      window.addEventListener("mouseup", handlePointerUp);
      window.addEventListener("touchmove", handlePointerMove);
      window.addEventListener("touchend", handlePointerUp);
      return () => {
        window.removeEventListener("mousemove", handlePointerMove);
        window.removeEventListener("mouseup", handlePointerUp);
        window.removeEventListener("touchmove", handlePointerMove);
        window.removeEventListener("touchend", handlePointerUp);
      };
    }
  }, [dragging, handlePointerMove, handlePointerUp]);

  if (!contextDuration) return null;

  const startPct = ((trimStart ?? 0) / contextDuration) * 100;
  const endPct = ((trimEnd ?? contextDuration) / contextDuration) * 100;
  const widthPct = endPct - startPct;

  const fmt = (s) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return m > 0 ? `${m}:${String(sec).padStart(2, "0")}` : `${sec}s`;
  };

  return (
    <div className="select-none">
      {/* Time labels */}
      <div className="flex justify-between text-[10px] text-slate-500 mb-1 px-0.5">
        <span>0s</span>
        <span>{fmt(contextDuration)}</span>
      </div>

      {/* Timeline bar */}
      <div
        ref={barRef}
        className="relative h-8 rounded-md bg-slate-200 dark:bg-slate-700 cursor-pointer"
      >
        {/* Selected region */}
        <div
          className="absolute top-0 h-full bg-purple-600/30 border-y border-purple-500/50"
          style={{ left: `${startPct}%`, width: `${widthPct}%` }}
        />

        {/* Start handle */}
        <div
          className="absolute top-0 h-full w-2.5 bg-purple-500 cursor-ew-resize rounded-l-sm hover:bg-purple-400 transition-colors z-10 flex items-center justify-center"
          style={{ left: `calc(${startPct}% - 5px)` }}
          onMouseDown={handlePointerDown("start")}
          onTouchStart={handlePointerDown("start")}
        >
          <div className="w-0.5 h-3 bg-white/60 rounded-full" />
        </div>

        {/* End handle */}
        <div
          className="absolute top-0 h-full w-2.5 bg-purple-500 cursor-ew-resize rounded-r-sm hover:bg-purple-400 transition-colors z-10 flex items-center justify-center"
          style={{ left: `calc(${endPct}% - 5px)` }}
          onMouseDown={handlePointerDown("end")}
          onTouchStart={handlePointerDown("end")}
        >
          <div className="w-0.5 h-3 bg-white/60 rounded-full" />
        </div>
      </div>

      {/* Current drag indicator */}
      {dragging && (
        <p className="text-xs text-purple-400 text-center mt-1">
          Dragging {dragging} handle…
        </p>
      )}
    </div>
  );
}
