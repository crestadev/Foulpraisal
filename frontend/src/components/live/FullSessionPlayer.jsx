/**
 * FullSessionPlayer — video player for full session recording with seek-to-incident.
 */
import { useRef, useEffect, forwardRef, useImperativeHandle } from "react";

const FullSessionPlayer = forwardRef(function FullSessionPlayer({ src }, ref) {
  const videoRef = useRef(null);

  useImperativeHandle(ref, () => ({
    seekTo(seconds) {
      if (videoRef.current) {
        videoRef.current.currentTime = seconds;
        videoRef.current.play().catch(() => {});
      }
    },
    get currentTime() {
      return videoRef.current?.currentTime ?? 0;
    },
  }));

  if (!src) {
    return (
      <div className="flex items-center justify-center h-full min-h-[300px] rounded-xl bg-black text-slate-400 dark:text-slate-500 text-sm">
        No recording available.
      </div>
    );
  }

  return (
    <div className="relative rounded-xl overflow-hidden bg-black">
      <video
        ref={videoRef}
        src={src}
        controls
        className="w-full max-h-[70vh] object-contain"
      />
    </div>
  );
});

export default FullSessionPlayer;
