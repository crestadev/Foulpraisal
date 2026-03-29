/**
 * IncidentMiniPlayer — small clip player for a single incident.
 * Supports anchor seeking and autoplay muted.
 * Clearly smaller than the full-session player.
 */
import { useRef, useEffect, useCallback, useState } from "react";
import { SkipForward, AlertTriangle } from "lucide-react";

export default function IncidentMiniPlayer({
  clipUrl,
  anchorSeconds,
  autoplay = true,
}) {
  const videoRef = useRef(null);
  const [error, setError] = useState(null);

  // Reset error + reload when clip URL changes
  useEffect(() => {
    setError(null);
    const el = videoRef.current;
    if (!el || !clipUrl) return;
    el.load();
    if (autoplay) {
      el.muted = true;
      el.play().catch(() => {});
    }
  }, [clipUrl, autoplay]);

  const seekToAnchor = useCallback(() => {
    const el = videoRef.current;
    if (!el || anchorSeconds == null) return;
    el.currentTime = anchorSeconds;
    el.play().catch(() => {});
  }, [anchorSeconds]);

  if (!clipUrl) return null;

  return (
    <div className="rounded-lg overflow-hidden bg-black border border-slate-200 dark:border-slate-700">
      {/* Video */}
      <video
        ref={videoRef}
        src={clipUrl}
        controls
        playsInline
        preload="auto"
        className="w-full max-h-80 object-contain bg-black"
        onError={() => setError("Clip failed to load")}
      />

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-2 px-2.5 py-1.5 bg-red-50 dark:bg-red-900/30 border-t border-red-200 dark:border-red-800/50">
          <AlertTriangle size={12} className="text-red-400 shrink-0" />
          <span className="text-[11px] text-red-600 dark:text-red-300">{error}</span>
        </div>
      )}

      {/* Anchor seek bar */}
      {anchorSeconds != null && (
        <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700/60">
          <button
            onClick={seekToAnchor}
            className="flex items-center gap-1 text-[11px] text-purple-600 dark:text-purple-400 hover:text-purple-500 dark:hover:text-purple-300 transition"
          >
            <SkipForward size={11} />
            Jump to anchor ({Math.floor(anchorSeconds / 60)}:
            {String(Math.floor(anchorSeconds % 60)).padStart(2, "0")})
          </button>
          <span className="text-[10px] text-slate-500 dark:text-slate-600 ml-auto">Incident clip</span>
        </div>
      )}
    </div>
  );
}
