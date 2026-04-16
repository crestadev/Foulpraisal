import { useState, useEffect, useRef } from "react";
import { Play, Maximize2, X, XCircle, Loader2, AlertTriangle, ArrowLeft, RotateCcw, Shield } from "lucide-react";
import IncidentMiniPitch from "../analytics/IncidentMiniPitch";
import { formatTime } from "../../utils/format";

export default function VideoTab({ job, match, seekTo, analytics, foulReviewContext, onBackToFoulReview, onMatchReload }) {
  const videoUrl = job?.result_video_url;
  const posterUrl = job?.result_video_poster_url;
  const matchVideoUrl = match?.video;

  // Both videos available → show toggle tabs
  const hasBoth = !!videoUrl && !!matchVideoUrl;
  const [activeTab, setActiveTab] = useState("annotated");

  // Determine which URL to play based on tab selection
  const activeUrl = hasBoth
    ? (activeTab === "annotated" ? videoUrl : matchVideoUrl)
    : (videoUrl || matchVideoUrl || null);
  const isAnnotated = hasBoth ? activeTab === "annotated" : !!videoUrl;

  if (!activeUrl) {
    const canUpload = !match?.video && ["draft", "scheduled"].includes(match?.status) && match?.source_type !== "live";
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 py-20 text-center shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
        <AlertTriangle size={32} className="text-slate-300 dark:text-slate-600" />
        <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          {canUpload ? "No video uploaded yet" : "Video not available"}
        </h3>
        <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm">
          {canUpload
            ? "Go to the Overview tab to upload a match video file."
            : "No video is available for this match yet."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Video source tabs — only show when both annotated and original are available */}
      {hasBoth && !foulReviewContext && (
        <div className="flex gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            onClick={() => setActiveTab("annotated")}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "annotated"
                ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
            }`}
          >
            Annotated Video
          </button>
          <button
            onClick={() => setActiveTab("match")}
            className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "match"
                ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
            }`}
          >
            Match Video
          </button>
        </div>
      )}

      {/* Foul review context banner */}
      {foulReviewContext && (
        <FoulReviewBanner
          candidate={foulReviewContext}
          onBack={onBackToFoulReview}
        />
      )}

      {foulReviewContext ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="space-y-3">
            <VideoPlayer
              videoUrl={activeUrl}
              posterUrl={isAnnotated ? posterUrl : undefined}
              seekTo={seekTo}
              label={isAnnotated ? "Annotated Video" : "Match Video"}
              foulReviewContext={foulReviewContext}
            />
            <IncidentTimeStrip candidate={foulReviewContext} analytics={analytics} />
          </div>
          <div className="space-y-3">
            <IncidentMiniPitch analytics={analytics} candidate={foulReviewContext} compact />
            <IncidentContextCard candidate={foulReviewContext} />
          </div>
        </div>
      ) : (
        <VideoPlayer
          videoUrl={activeUrl}
          posterUrl={isAnnotated ? posterUrl : undefined}
          seekTo={seekTo}
          label={isAnnotated ? "Annotated Video" : "Match Video"}
          foulReviewContext={foulReviewContext}
        />
      )}
    </div>
  );
}

function VideoPlayer({ videoUrl, posterUrl, seekTo, label = "Annotated Video", foulReviewContext }) {
  const [expanded, setExpanded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoLoading, setVideoLoading] = useState(true);
  const videoRef = useRef(null);

  // Seek to timestamp when seekTo changes (supports { time, nonce } objects)
  const seekTime = typeof seekTo === "object" && seekTo !== null ? seekTo.time : seekTo;
  useEffect(() => {
    if (seekTime != null && videoRef.current) {
      const v = videoRef.current;
      const doSeek = () => { v.currentTime = seekTime; };
      if (v.readyState >= 1) {
        doSeek();
      } else {
        v.addEventListener("loadedmetadata", doSeek, { once: true });
      }
    }
  }, [seekTo]); // depend on full seekTo so nonce changes re-trigger

  const handleReplayIncident = () => {
    if (foulReviewContext?.start_time_s != null && videoRef.current) {
      videoRef.current.currentTime = foulReviewContext.start_time_s;
      videoRef.current.play().catch(() => {});
    }
  };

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
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Video preview could not be played.</p>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">The file may be missing or use an unsupported format.</p>
      </div>
    );
  }

  return (
    <>
      <div className="app-section-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 px-5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Play size={16} />
            {label}
          </h3>
          <div className="flex items-center gap-2">
            {foulReviewContext && (
              <button
                onClick={handleReplayIncident}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
              >
                <RotateCcw size={12} />
                Replay Incident
              </button>
            )}
            <button
              onClick={() => setExpanded(true)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Maximize2 size={14} />
              Expand
            </button>
          </div>
        </div>
        <div className="bg-black">
          <div className="relative mx-auto w-full max-w-4xl" style={{ aspectRatio: "16/9" }}>
            <video
              ref={videoRef}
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

function FoulReviewBanner({ candidate, onBack }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
      <div className="flex items-center gap-3">
        <Shield size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
            Reviewing AI foul candidate: {candidate.incident_id || "Unknown"}
          </p>
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Match time: {formatTime(candidate.start_time_s)} – {formatTime(candidate.end_time_s)}
            {candidate.prob_foul != null && ` · Foul score: ${(candidate.prob_foul * 100).toFixed(1)}%`}
          </p>
        </div>
      </div>
      {onBack && (
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/30 transition shrink-0"
        >
          <ArrowLeft size={12} />
          Back to Foul Review
        </button>
      )}
    </div>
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

/* ── Incident Time Strip (shows where the incident falls in the match timeline) ── */
function IncidentTimeStrip({ candidate, analytics }) {
  const duration = analytics?.summary?.duration_sec;
  if (!duration || !candidate?.start_time_s) return null;

  const startPct = Math.max(0, Math.min(100, (candidate.start_time_s / duration) * 100));
  const endPct = Math.max(0, Math.min(100, ((candidate.end_time_s || candidate.start_time_s) / duration) * 100));
  const widthPct = Math.max(0.5, endPct - startPct);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 px-4 py-3 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
        Incident Position in Match Timeline
      </p>
      <div className="relative h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
        <div
          className="absolute top-0 h-full rounded-full bg-amber-400"
          style={{ left: `${startPct}%`, width: `${widthPct}%` }}
        />
      </div>
      <div className="flex justify-between mt-1.5 text-[10px] text-slate-400">
        <span>0:00</span>
        <span className="font-semibold text-amber-600">
          {formatTime(candidate.start_time_s)} – {formatTime(candidate.end_time_s)}
        </span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}

/* ── Incident Context Card (sidebar metadata for foul review) ── */
function IncidentContextCard({ candidate }) {
  const isFoul = candidate.predicted_label === "foul";

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 p-3.5 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
      <h4 className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
        Review Context
      </h4>
      <div className="space-y-1.5">
        <CtxRow label="Incident" value={candidate.incident_id || "—"} />
        <CtxRow
          label="Verdict"
          value={isFoul ? "Potential Foul" : "No Foul"}
          valueClass={isFoul ? "text-amber-600" : "text-green-600"}
        />
        <CtxRow
          label="Foul Score"
          value={candidate.prob_foul != null ? `${(candidate.prob_foul * 100).toFixed(1)}%` : "N/A"}
        />
        <CtxRow
          label="Match Window"
          value={`${formatTime(candidate.start_time_s)} – ${formatTime(candidate.end_time_s)}`}
          mono
        />
        <CtxRow
          label="Duration"
          value={candidate.duration_s != null ? `${candidate.duration_s.toFixed(1)}s` : "—"}
        />
      </div>
    </div>
  );
}

function CtxRow({ label, value, valueClass = "text-slate-700 dark:text-slate-200", mono = false }) {
  return (
    <div className="flex justify-between text-[11px]">
      <span className="text-slate-400 dark:text-slate-500">{label}</span>
      <span className={`font-medium ${mono ? "font-mono" : ""} ${valueClass}`}>{value}</span>
    </div>
  );
}
