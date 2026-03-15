import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { getMatch, deleteMatch } from "../api/matches";
import {
  startAnalysis,
  getAnalysisStatus,
  cancelAnalysis,
  getMatchAnalyses,
} from "../api/analysis";
import {
  Play,
  Loader2,
  CheckCircle,
  XCircle,
  Ban,
  Maximize2,
  X,
  Trash2,
  AlertTriangle,
  BarChart3,
  Crosshair,
} from "lucide-react";
import Header from "../components/layout/Header";
import { SummaryCards, BallControlBar, PitchMap } from "../components/analytics";
import { PageContainer } from "../components/ui";

export default function MatchResult() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [match, setMatch] = useState(null);
  const [job, setJob] = useState(null);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const { data: matchData } = await getMatch(id);
      setMatch(matchData);
      const { data: jobs } = await getMatchAnalyses(id);
      const list = jobs.results || jobs;
      if (list.length > 0) setJob(list[0]);
    } catch {
      setError("Failed to load match.");
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!job || !["pending", "running"].includes(job.status)) {
      setPolling(false);
      return;
    }
    setPolling(true);
    const interval = setInterval(async () => {
      try {
        const { data } = await getAnalysisStatus(job.id);
        setJob(data);
        if (!["pending", "running"].includes(data.status)) {
          clearInterval(interval);
          setPolling(false);
          loadData();
        }
      } catch {
        clearInterval(interval);
        setPolling(false);
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [job?.id, job?.status, loadData]);

  const handleStart = async () => {
    setError("");
    try {
      const { data } = await startAnalysis(id);
      setJob(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to start analysis.");
    }
  };

  const handleCancel = async () => {
    if (!job) return;
    try {
      const { data } = await cancelAnalysis(job.id);
      setJob(data);
    } catch {
      setError("Failed to cancel.");
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteMatch(id);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to delete match.");
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  if (!match) {
    return (
      <>
        <Header title="Match" />
        <div className="flex justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      </>
    );
  }

  const isRunning = job && ["pending", "running"].includes(job.status);

  return (
    <>
      <Header title={match.title} />
      <PageContainer className="space-y-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
        )}

        {/* Match info + delete */}
        <div className="app-section-card p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">{match.title}</h2>
              {match.description && (
                <p className="mt-1 text-sm text-gray-500">{match.description}</p>
              )}
              <p className="mt-1 text-xs text-gray-400">
                Uploaded {new Date(match.created_at).toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={match.status} />
              <CalibrateButton matchId={id} analytics={job?.analytics} />
              <button
                onClick={() => setShowDeleteConfirm(true)}
                disabled={isRunning}
                className="btn-secondary border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40"
                title={isRunning ? "Cannot delete while analysis is running" : "Delete match"}
              >
                <Trash2 size={14} />
                Delete
              </button>
            </div>
          </div>
        </div>

        {/* Analysis controls */}
        <AnalysisPanel
          job={job}
          onStart={handleStart}
          onCancel={handleCancel}
          polling={polling}
        />

        {/* Results */}
        {job?.status === "completed" && job.result_json && (
          <ResultsView
            data={job.result_json}
            analytics={job.analytics}
            videoUrl={job.result_video_url}
            posterUrl={job.result_video_poster_url}
            matchId={id}
          />
        )}
      </PageContainer>

      {/* Delete confirmation dialog */}
      {showDeleteConfirm && (
        <ConfirmDialog
          title="Delete Match"
          message={`Permanently delete "${match.title}" and all analysis results? This cannot be undone.`}
          confirmLabel={deleting ? "Deleting…" : "Delete Permanently"}
          onConfirm={handleDelete}
          onCancel={() => setShowDeleteConfirm(false)}
          loading={deleting}
        />
      )}
    </>
  );
}

/* ─── Shared modal backdrop ─── */

function ModalBackdrop({ children, onClose }) {
  const backdropRef = useRef(null);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const handleBackdropClick = (e) => {
    if (e.target === backdropRef.current) onClose();
  };

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      {children}
    </div>
  );
}

/* ─── Confirm dialog ─── */

function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel, loading }) {
  return (
    <ModalBackdrop onClose={onCancel}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100">
            <AlertTriangle size={20} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
            <p className="mt-1 text-sm text-gray-500">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

/* ─── Sub-components ─── */

function CalibrateButton({ matchId, analytics }) {
  const calStatus = analytics?.calibration_status;
  const isCalibrated = calStatus === "calibrated";
  const isInvalid = calStatus === "invalid";

  let label = "Calibrate Pitch";
  let badgeCls = "";
  let title = "Set up pitch calibration for speed/distance tracking";

  if (isCalibrated) {
    label = "Edit Calibration";
    badgeCls = "ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-green-500";
    title = "Pitch is calibrated — click to edit";
  } else if (isInvalid) {
    label = "Recalibrate";
    badgeCls = "ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500";
    title = "Calibration is invalid — click to fix";
  }

  return (
    <Link
      to={`/matches/${matchId}/calibrate`}
      className="btn-secondary px-3 py-1.5 text-xs font-semibold text-blue-600 border-blue-200 hover:bg-blue-50"
      title={title}
    >
      <Crosshair size={14} />
      {label}
      {badgeCls && <span className={badgeCls} />}
    </Link>
  );
}

function StatusBadge({ status }) {
  const map = {
    uploaded: "bg-yellow-100 text-yellow-700",
    processing: "bg-blue-100 text-blue-700",
    completed: "bg-green-100 text-green-700",
    failed: "bg-red-100 text-red-700",
  };
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-medium ${map[status] || "bg-gray-100"}`}>
      {status}
    </span>
  );
}

function AnalysisPanel({ job, onStart, onCancel, polling }) {
  if (!job) {
    return (
      <div className="app-section-card p-5 text-center">
        <p className="mb-3 text-sm text-slate-500">No analysis has been run yet.</p>
        <button
          onClick={onStart}
          className="btn-primary"
        >
          <Play size={16} />
          Start Analysis
        </button>
      </div>
    );
  }

  if (job.status === "pending" || job.status === "running") {
    return (
      <div className="app-section-card p-5">
        <div className="flex items-center gap-3 mb-3">
          <Loader2 size={20} className="animate-spin text-blue-600" />
          <span className="font-medium text-slate-700">
            {job.step_message || "Starting analysis…"}
          </span>
        </div>
        <div className="mb-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-blue-600 transition-all duration-500"
            style={{ width: `${job.progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-500">{job.progress}% complete</span>
          <button
            onClick={onCancel}
            className="btn-secondary border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            <Ban size={14} />
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (job.status === "completed") {
    return (
      <div className="app-section-card flex items-center gap-3 bg-emerald-50 p-5">
        <CheckCircle size={20} className="text-green-600" />
        <span className="text-sm font-medium text-green-700">Analysis complete</span>
      </div>
    );
  }

  if (job.status === "failed") {
    return (
      <div className="app-section-card bg-red-50 p-5">
        <div className="flex items-center gap-3 mb-2">
          <XCircle size={20} className="text-red-600" />
          <span className="text-sm font-medium text-red-700">Analysis failed</span>
        </div>
        {job.error_message && (
          <p className="mb-3 text-xs text-red-500">{job.error_message}</p>
        )}
        <button
          onClick={onStart}
          className="btn-primary"
        >
          <Play size={16} />
          Retry Analysis
        </button>
      </div>
    );
  }

  return (
    <div className="app-section-card bg-slate-50 p-5">
      <div className="flex items-center gap-3 mb-2">
        <Ban size={20} className="text-gray-500" />
        <span className="text-sm font-medium text-slate-600">Analysis was cancelled</span>
      </div>
      <button
        onClick={onStart}
        className="btn-primary"
      >
        <Play size={16} />
        Restart Analysis
      </button>
    </div>
  );
}

/* ─── Video player with expand modal ─── */

function VideoPlayer({ videoUrl, posterUrl }) {
  const [expanded, setExpanded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoLoading, setVideoLoading] = useState(true);

  const handleVideoError = (e) => {
    console.error("Video playback failed:", videoUrl, e.target?.error);
    setVideoError(true);
  };

  // Cache-bust to avoid stale browser caches after re-analysis.
  // Use a stable random key per component mount (not Date.now() per render).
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
      <div className="app-section-card p-5">
        <div className="flex items-center gap-2 mb-3">
          <Play size={18} className="text-gray-400" />
          <h3 className="font-semibold text-gray-700">Annotated Video</h3>
        </div>
        <div className="mx-auto max-w-2xl">
          <div
            className="flex flex-col items-center justify-center gap-2 rounded-lg bg-slate-100 text-center"
            style={{ aspectRatio: "16/9" }}
          >
            <XCircle size={32} className="text-slate-400" />
            <p className="text-sm font-medium text-slate-600">
              Processed video preview could not be played.
            </p>
            <p className="text-xs text-slate-400">
              The video file may be missing or use an unsupported format.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Inline contained preview */}
      <div className="app-section-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="flex items-center gap-2 font-semibold text-gray-700">
            <Play size={18} />
            Annotated Video
          </h3>
          <button
            onClick={() => setExpanded(true)}
            className="btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            <Maximize2 size={14} />
            Expand
          </button>
        </div>
        {/* 16:9 contained preview — max-w-2xl keeps it moderate */}
        <div className="mx-auto max-w-2xl">
          <div className="relative w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: "16/9" }}>
            <video
              controls
              preload="metadata"
              poster={poster}
              className="absolute inset-0 h-full w-full object-contain"
              src={src}
              onError={handleVideoError}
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

      {/* Expanded modal */}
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
                onError={handleVideoError}
              />
            </div>
          </div>
        </ModalBackdrop>
      )}
    </>
  );
}

/* ─── Results view ─── */

function ResultsView({ data, analytics, videoUrl, posterUrl, matchId }) {
  const a = analytics || {};

  return (
    <div className="space-y-6">
      {videoUrl ? (
        <VideoPlayer videoUrl={videoUrl} posterUrl={posterUrl} />
      ) : (
        <div className="app-section-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Play size={18} className="text-gray-400" />
            <h3 className="font-semibold text-gray-700">Annotated Video</h3>
          </div>
          <div className="mx-auto max-w-2xl">
            <div
              className="flex flex-col items-center justify-center gap-2 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-center"
              style={{ aspectRatio: "16/9" }}
            >
              <AlertTriangle size={28} className="text-slate-300" />
              <p className="text-sm font-medium text-slate-500">Annotated video not available</p>
              <p className="text-xs text-slate-400">Video generation may have been skipped or failed.</p>
            </div>
          </div>
        </div>
      )}

      {a.summary && <SummaryCards summary={a.summary} />}

      {a.ball_control && <BallControlBar ballControl={a.ball_control} />}

      {/* Pitch map preview (when calibrated position data exists) */}
      {a.pitch_positions && a.pitch_positions.length > 0 && (
        <PitchMap
          pitchPositions={a.pitch_positions}
          pitchDimensions={a.pitch_dimensions}
          calibrationStatus={a.calibration_status}
          calibrationWarnings={a.calibration_warnings}
          calibrationPointCount={a.calibration_point_count}
          calibrationQuality={a.calibration_quality}
          calibrationAvgError={a.calibration_avg_error}
          calibrationMaxError={a.calibration_max_error}
        />
      )}

      {/* Link to full analytics dashboard */}
      {analytics && (
        <Link
          to={`/matches/${matchId}/analytics`}
          className="flex items-center justify-center gap-2 rounded-xl bg-blue-50 py-4 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-100 transition-colors"
        >
          <BarChart3 size={18} />
          View Full Analytics Dashboard
        </Link>
      )}

      {/* Raw JSON — visible only in dev for debugging */}
      {import.meta.env.DEV && (
        <details className="app-section-card p-5 opacity-60">
          <summary className="cursor-pointer text-xs font-medium text-gray-400">
            Debug: Raw Analysis Data
          </summary>
          <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-gray-900 p-4 text-xs text-green-400">
            {JSON.stringify(data, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
