import { useState, useEffect, useRef } from "react";
import { Play, Maximize2, X, XCircle, Loader2, AlertTriangle } from "lucide-react";

export default function VideoTab({ job }) {
  const videoUrl = job?.result_video_url;
  const posterUrl = job?.result_video_poster_url;

  if (!videoUrl) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-white py-20 text-center">
        <AlertTriangle size={32} className="text-slate-300" />
        <h3 className="text-sm font-semibold text-slate-600">
          Annotated video not available
        </h3>
        <p className="text-xs text-slate-400 max-w-sm">
          Video generation may have been skipped or the analysis hasn't completed yet.
        </p>
      </div>
    );
  }

  return <VideoPlayer videoUrl={videoUrl} posterUrl={posterUrl} />;
}

function VideoPlayer({ videoUrl, posterUrl }) {
  const [expanded, setExpanded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoLoading, setVideoLoading] = useState(true);

  const [cacheBust] = useState(() => Date.now());
  const bustUrl = (url) => {
    if (!url) return url;
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}v=${cacheBust}`;
  };

  const src = bustUrl(videoUrl);
  const poster = posterUrl ? bustUrl(posterUrl) : undefined;

  if (videoError) {
    return (
      <div className="app-section-card p-6 text-center">
        <XCircle size={32} className="mx-auto text-slate-400 mb-3" />
        <p className="text-sm font-medium text-slate-600">Video preview could not be played.</p>
        <p className="text-xs text-slate-400 mt-1">The file may be missing or use an unsupported format.</p>
      </div>
    );
  }

  return (
    <>
      <div className="app-section-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <Play size={16} />
            Annotated Video
          </h3>
          <button
            onClick={() => setExpanded(true)}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            <Maximize2 size={14} />
            Expand
          </button>
        </div>
        <div className="bg-black">
          <div className="relative mx-auto w-full max-w-4xl" style={{ aspectRatio: "16/9" }}>
            <video
              controls
              preload="metadata"
              poster={poster}
              className="absolute inset-0 h-full w-full object-contain"
              src={src}
              onError={() => setVideoError(true)}
              onLoadedData={() => setVideoLoading(false)}
            />
            {videoLoading && !poster && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/80">
                <Loader2 size={28} className="animate-spin text-white/60" />
              </div>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <ModalBackdrop onClose={() => setExpanded(false)}>
          <div className="relative w-full max-w-6xl">
            <button
              onClick={() => setExpanded(false)}
              className="absolute -top-10 right-0 flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium text-white backdrop-blur hover:bg-white/20"
            >
              <X size={16} />
              Close
            </button>
            <div className="overflow-hidden rounded-xl bg-black" style={{ aspectRatio: "16/9" }}>
              <video
                controls
                autoPlay
                preload="auto"
                poster={poster}
                className="h-full w-full object-contain"
                src={src}
                onError={() => setVideoError(true)}
              />
            </div>
          </div>
        </ModalBackdrop>
      )}
    </>
  );
}

function ModalBackdrop({ children, onClose }) {
  const backdropRef = useRef(null);
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div
      ref={backdropRef}
      onClick={(e) => e.target === backdropRef.current && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      {children}
    </div>
  );
}
