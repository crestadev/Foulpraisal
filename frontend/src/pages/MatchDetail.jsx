import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import { getMatch, deleteMatch, updateMatch } from "../api/matches";
import {
  startAnalysis,
  getAnalysisStatus,
  cancelAnalysis,
  getMatchAnalyses,
} from "../api/analysis";
import {
  ArrowLeft,
  Loader2,
  Trash2,
  AlertTriangle,
  ChevronRight,
  Lock,
} from "lucide-react";
import { PageContainer } from "../components/ui";
import OverviewTab from "../components/match/OverviewTab";
import VideoTab from "../components/match/VideoTab";
import PlayersTab from "../components/match/PlayersTab";
import TacticalTab from "../components/match/TacticalTab";
import CalibrationTab from "../components/match/CalibrationTab";
import QualityTab from "../components/match/QualityTab";
import FoulReviewTab from "../components/match/FoulReviewTab";

import MatchSourceBadge from "../components/shared/MatchSourceBadge";
import useAuth from "../hooks/useAuth";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "video", label: "Video" },
  { key: "players", label: "Players" },
  { key: "tactical", label: "Tactical View" },
  { key: "calibration", label: "Calibration" },
  { key: "quality", label: "Quality" },
  { key: "fouls", label: "Foul Review" },
];

export default function MatchDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [match, setMatch] = useState(null);
  const [job, setJob] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = searchParams.get("tab");
    return TABS.some(t => t.key === tabParam) ? tabParam : "overview";
  });
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [videoSeekTo, setVideoSeekTo] = useState(null);
  const seekNonceRef = useRef(0);
  const [foulReviewContext, setFoulReviewContext] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const { data: matchData } = await getMatch(id);
      setMatch(matchData);
      const { data: jobs } = await getMatchAnalyses(id);
      const list = jobs.results || jobs;
      if (list.length > 0) {
        const latestJob = list[0];
        setJob(latestJob);
        if (latestJob.status === "completed" && latestJob.analytics) {
          setAnalytics(latestJob.analytics);
        }
      }
    } catch {
      setError("Failed to load match.");
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Poll while job is running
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
      navigate("/matches", { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to delete match.");
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleMatchUpdate = async (updates) => {
    try {
      const { data } = await updateMatch(id, updates);
      setMatch(data);
    } catch {
      setError("Failed to save changes.");
    }
  };

  if (!match) {
    return (
      <div className="flex h-full items-center justify-center py-20">
        <Loader2 size={32} className="animate-spin text-blue-600" />
      </div>
    );
  }

  const isRunning = job && ["pending", "running"].includes(job.status);
  const isCompleted = job?.status === "completed";

  // Derive team names and colors from assignments or legacy fields
  const ta = match.team_assignments || [];
  const t1Assign = ta.find((a) => a.slot === 1);
  const t2Assign = ta.find((a) => a.slot === 2);
  const teamNames = {
    team_1: t1Assign?.team_name || match.team_1_name || "Team 1",
    team_2: t2Assign?.team_name || match.team_2_name || "Team 2",
  };
  const t1Color = t1Assign?.team_color || "#3b82f6";
  const t2Color = t2Assign?.team_color || "#ef4444";

  return (
    <div className="flex h-full flex-col">
      {/* Sticky top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-slate-700/80 dark:bg-slate-800/95">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb + actions */}
          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Link to="/dashboard" className="hover:text-blue-600">Dashboard</Link>
              <ChevronRight size={14} />
              <Link to="/matches" className="hover:text-blue-600">Matches</Link>
              <ChevronRight size={14} />
              <span className="font-medium text-slate-800 dark:text-slate-100 truncate max-w-[200px]">{match.title}</span>
            </div>
            <div className="flex items-center gap-2">
              <StatusChip status={match.status} />
              <MatchSourceBadge sourceType={match.source_type || "upload"} size="xs" />
              <CalibrationChip analytics={analytics} match={match} />
              {(teamNames.team_1 !== "Team 1" || teamNames.team_2 !== "Team 2") && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t1Color }} />
                  {teamNames.team_1}
                  <span className="text-slate-300 dark:text-slate-600 mx-0.5">vs</span>
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t2Color }} />
                  {teamNames.team_2}
                </span>
              )}
              {(user?.role_name === "org_admin" || user?.role_name === "system_owner" || String(match?.uploaded_by) === String(user?.id)) && (
                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={isRunning}
                  className="ml-2 rounded-lg border border-red-200 p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-40 dark:border-red-700 dark:hover:bg-red-900/30"
                  title="Delete match"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Tab bar */}
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {TABS.map(({ key, label }) => {
              const alwaysEnabled = ["overview"].includes(key);
              const foulsEnabled = key === "fouls";
              const calibrationEnabled = key === "calibration";
              const videoEnabled = key === "video" && match?.video;
              const analysisEnabled = !["overview", "video", "calibration", "fouls"].includes(key) && isCompleted;
              const disabled = !alwaysEnabled && !foulsEnabled && !calibrationEnabled && !videoEnabled && !analysisEnabled;
              const tooltip = disabled ? "Run analysis first to unlock this section" : undefined;
              return (
                <button
                  key={key}
                  onClick={() => !disabled && setActiveTab(key)}
                  disabled={disabled}
                  title={tooltip}
                  className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                    activeTab === key
                      ? "border-blue-600 text-blue-600"
                      : disabled
                      ? "border-transparent text-slate-300 dark:text-slate-600 cursor-not-allowed"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {disabled && <Lock size={11} />}
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Error banner */}
      {error && (
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            <AlertTriangle size={16} />
            {error}
            <button onClick={() => setError("")} className="ml-auto text-red-400 hover:text-red-600">&times;</button>
          </div>
        </div>
      )}

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto">
        <PageContainer className="space-y-6 pb-12">
          {activeTab === "overview" && (
            <OverviewTab
              match={match}
              job={job}
              analytics={analytics}
              teamNames={teamNames}
              onStart={handleStart}
              onCancel={handleCancel}
              polling={polling}
              onNavigateTab={setActiveTab}
              onMatchReload={loadData}
            />
          )}
          {activeTab === "video" && (
            <VideoTab
              job={job}
              match={match}
              seekTo={videoSeekTo}
              analytics={analytics}
              foulReviewContext={foulReviewContext}
              onBackToFoulReview={() => {
                setFoulReviewContext(null);
                setActiveTab("fouls");
              }}
            />
          )}
          {activeTab === "players" && (
            <PlayersTab
              match={match}
              analytics={analytics}
              teamNames={teamNames}
              onMatchUpdate={handleMatchUpdate}
            />
          )}
          {activeTab === "tactical" && (
            <TacticalTab analytics={analytics} teamNames={teamNames} />
          )}
          {activeTab === "calibration" && (
            <CalibrationTab matchId={id} onCalibrationSaved={loadData} />
          )}
          {activeTab === "quality" && (
            <QualityTab analytics={analytics} job={job} />
          )}
          {activeTab === "fouls" && (
            <FoulReviewTab matchId={id} match={match} analytics={analytics} onOpenInMatchVideo={(candidate) => {
              setFoulReviewContext(candidate);
              seekNonceRef.current += 1;
              setVideoSeekTo({ time: candidate.start_time_s, nonce: seekNonceRef.current });
              setActiveTab("video");
            }} />
          )}
        </PageContainer>
      </div>

      {/* Delete confirmation */}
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
    </div>
  );
}

/* ── Status chip ── */
function StatusChip({ status }) {
  const map = {
    uploaded: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
    processing: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
    completed: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
    failed: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
    live: "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300",
  };
  const labels = {
    uploaded: "Saved",
    processing: "Processing",
    completed: "Completed",
    failed: "Failed",
    live: "Live",
  };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[status] || "bg-slate-100 dark:bg-slate-700"}`}>
      {labels[status] || status}
    </span>
  );
}

/* ── Calibration chip ── */
function CalibrationChip({ analytics, match }) {
  // After analysis we can check analytics data
  if (analytics) {
    const s = analytics.calibration_status;
    const q = analytics.calibration_quality;
    if (s === "calibrated" && q !== "weak") {
      return (
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-green-100 dark:bg-green-900/30 px-2 py-0.5 text-[11px] font-semibold text-green-700 dark:text-green-300" title="Pitch calibration is active">
          Calibrated
        </span>
      );
    }
    if (s === "calibrated" && q === "weak") {
      return (
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300" title="Calibration quality is weak — consider recalibrating">
          Weak calibration
        </span>
      );
    }
    if (s === "invalid") {
      return (
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300" title="Calibration is invalid">
          Invalid calibration
        </span>
      );
    }
  }
  // Pre-analysis: show "Not calibrated" if match has video
  if (match?.video) {
    return (
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400" title="Calibrate pitch for accurate speed, distance, and tactical analytics">
        Not calibrated
      </span>
    );
  }
  return null;
}

/* ── Confirm dialog ── */
function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel, loading }) {
  const backdropRef = useRef(null);
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onCancel(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onCancel]);

  return (
    <div
      ref={backdropRef}
      onClick={(e) => e.target === backdropRef.current && onCancel()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800">
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
            <AlertTriangle size={20} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} disabled={loading} className="btn-secondary">Cancel</button>
          <button onClick={onConfirm} disabled={loading} className="btn-danger">
            {loading && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
