import { useState, useEffect, useCallback, useRef, useMemo, forwardRef } from "react";
import {
  Play,
  Loader2,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Shield,
  Info,
  Film,
  Search,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  MessageSquare,
  Ban,
  Eye,
  RotateCcw,
  Hash,
  Timer,
  TrendingUp,
  StopCircle,
} from "lucide-react";
import { SectionCard } from "../ui";
import {
  startFoulReview,
  getFoulReviewStatus,
  getMatchFoulReviews,
  getFoulCandidates,
  updateCandidateReview,
  cancelFoulReview,
  getMatchFoulIncidents,
} from "../../api/analysis";
import IncidentMiniPitch from "../analytics/IncidentMiniPitch";
import StableClipPlayer from "./StableClipPlayer";
import { formatTime } from "../../utils/format";
import useSubscriptionGate from "../../hooks/useSubscriptionGate";
import SubscriptionGateModal from "../ui/SubscriptionGateModal";

/* ── Helpers ── */

function formatEta(seconds) {
  if (seconds == null || seconds < 0) return "Estimating time remaining…";
  if (seconds === 0) return "";
  const s = Math.round(seconds);
  if (s < 60) return `About ${s}s remaining`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `About ${m}m ${rem}s remaining` : `About ${m}m remaining`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m > 0 ? `About ${h}h ${String(m).padStart(2, "0")}m remaining` : `About ${h}h remaining`;
}

/** Deduplicate candidates by incident_id (or id), keeping latest entry */
function deduplicateCandidates(arr) {
  const map = new Map();
  for (const c of arr) map.set(c.incident_id || c.id, c);
  return [...map.values()];
}

export default function FoulReviewTab({ matchId, match, analytics, readOnly = false, onOpenInMatchVideo }) {
  /* ── Subscription gate ── */
  const { isPremium, isOrgAdmin, gate, gateModal } = useSubscriptionGate();

  /* ── Core state ── */
  const [job, setJob] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [liveIncidents, setLiveIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [polling, setPolling] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedSource, setSelectedSource] = useState("ai"); // "ai" | "live"
  const [cancelling, setCancelling] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showRerunModal, setShowRerunModal] = useState(false);

  /* ── Browser panel state ── */
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("probability");
  const [showOther, setShowOther] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const selectedRowRef = useRef(null);
  const AI_PAGE_SIZE = 10;
  const [foulPageSize, setFoulPageSize] = useState(AI_PAGE_SIZE);
  const [otherPageSize, setOtherPageSize] = useState(AI_PAGE_SIZE);

  /* -- Load latest foul review job + persisted candidates + imported incidents -- */
  const loadJob = useCallback(async () => {
    try {
      // Load AI foul review job
      const { data } = await getMatchFoulReviews(matchId);
      const list = data.results || data;
      if (list.length > 0) {
        setJob(list[0]);
        if (list[0].status === "completed") {
          try {
            const res = await getFoulCandidates(matchId);
            const cands = res.data.results || res.data;
            setCandidates(deduplicateCandidates(Array.isArray(cands) ? cands : []));
          } catch {
            setCandidates([]);
          }
        }
      }
    } catch {
      /* no reviews yet */
    }

    // Load imported live incidents
    try {
      const { data } = await getMatchFoulIncidents(matchId);
      const incidents = data.results || data;
      setLiveIncidents(Array.isArray(incidents) ? incidents : []);
    } catch {
      setLiveIncidents([]);
    }

    setLoading(false);
  }, [matchId]);

  useEffect(() => { loadJob(); }, [loadJob]);

  /* ── Poll while running ── */
  useEffect(() => {
    if (!job || !["pending", "running"].includes(job.status)) { setPolling(false); return; }
    setPolling(true);
    const interval = setInterval(async () => {
      try {
        const { data } = await getFoulReviewStatus(job.id);
        setJob(data);
        if (!["pending", "running"].includes(data.status)) {
          clearInterval(interval);
          setPolling(false);
          setCancelling(false);
          if (data.status === "completed") {
            try {
              const res = await getFoulCandidates(matchId);
              const cands = res.data.results || res.data;
              setCandidates(deduplicateCandidates(Array.isArray(cands) ? cands : []));
            } catch { /* ignore */ }
          }
        }
      } catch { clearInterval(interval); setPolling(false); }
    }, 2000);
    return () => clearInterval(interval);
  }, [job?.id, job?.status, matchId]);

  /* ── Auto-select first candidate ── */
  useEffect(() => {
    if (job?.status === "completed" && candidates.length > 0) {
      setSelectedId(candidates[0].id);
      setSelectedSource("ai");
    } else if (liveIncidents.length > 0) {
      setSelectedId(liveIncidents[0].id);
      setSelectedSource("live");
    } else {
      setSelectedId(null);
    }
  }, [job?.id, job?.status, candidates.length, liveIncidents.length]);

  /* ── Scroll selected row into view ── */
  useEffect(() => {
    if (selectedRowRef.current) {
      selectedRowRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedId]);

  const handleStart = async () => {
    if (!isPremium && !isOrgAdmin) { gate("AI Foul Review"); return; }
    setError("");
    setStarting(true);
    setShowRerunModal(false);
    try { const { data } = await startFoulReview(matchId); setJob(data); setCandidates([]); }
    catch (err) { setError(err.response?.data?.detail || "Failed to start foul review."); }
    finally { setStarting(false); }
  };

  // If user clicks Re-run when results already exist, show confirmation first
  const handleStartClick = () => {
    if (job && job.status === "completed" && candidates.length > 0) {
      setShowRerunModal(true);
    } else {
      handleStart();
    }
  };

  const handleCancel = async () => {
    if (!job) return;
    setShowCancelModal(false);
    setCancelling(true);
    setError("");
    try {
      const { data } = await cancelFoulReview(job.id);
      setJob(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to cancel foul review.");
      setCancelling(false);
    }
  };

  /* ── Review action handler (AI candidates) ── */
  const handleReviewAction = useCallback(async (candidateId, reviewStatus, reviewerNote) => {
    if (!isPremium && !isOrgAdmin) { gate("Foul Review"); return; }
    try {
      const payload = {};
      if (reviewStatus !== undefined) payload.review_status = reviewStatus;
      if (reviewerNote !== undefined) payload.reviewer_note = reviewerNote;
      const { data } = await updateCandidateReview(candidateId, payload);
      setCandidates(prev => prev.map(c => c.id === candidateId ? data : c));
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to save review.");
    }
  }, [isPremium, isOrgAdmin, gate]);

  /* ── Selection helpers ── */
  const selectAiCandidate = useCallback((id) => {
    setSelectedId(id);
    setSelectedSource("ai");
  }, []);

  const selectLiveIncident = useCallback((id) => {
    setSelectedId(id);
    setSelectedSource("live");
  }, []);

  /* ── Derived candidate lists (deduplicated + filtered) ── */
  const filteredCandidates = useMemo(() => {
    let list = [...candidates];
    if (filter === "fouls") list = list.filter(c => c.predicted_label === "foul");
    else if (filter === "reviewed") list = list.filter(c => c.review_status !== "unreviewed");
    else if (filter === "unreviewed") list = list.filter(c => c.review_status === "unreviewed");
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(c =>
        (c.incident_id || "").toLowerCase().includes(q) ||
        formatTime(c.start_time_s).includes(q)
      );
    }
    if (sortBy === "probability") list.sort((a, b) => (b.prob_foul ?? 0) - (a.prob_foul ?? 0));
    else list.sort((a, b) => (a.start_time_s ?? 0) - (b.start_time_s ?? 0));
    return list;
  }, [candidates, filter, sortBy, searchQuery]);

  const foulCandidates = useMemo(() => filteredCandidates.filter(c => c.predicted_label === "foul"), [filteredCandidates]);
  const otherCandidates = useMemo(() => filteredCandidates.filter(c => c.predicted_label !== "foul"), [filteredCandidates]);

  const selectedCandidate = selectedId != null && selectedSource === "ai"
    ? candidates.find(c => c.id === selectedId) : null;
  const selectedLiveInc = selectedId != null && selectedSource === "live"
    ? liveIncidents.find(c => c.id === selectedId) : null;

  /* ── Loading spinner ── */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={28} className="animate-spin text-blue-600" />
      </div>
    );
  }

  const isRunning = job && ["pending", "running"].includes(job.status);
  const isCompleted = job?.status === "completed";
  const isFailed = job?.status === "failed";
  const isCancelled = job?.status === "cancelled";
  const hasWorkspace = isCompleted || liveIncidents.length > 0;

  return (
    <>
      {/* ── Header ── */}
      <SectionCard>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Shield size={18} className="text-amber-500" />
              AI-Assisted Foul Review
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              AI-powered scan to surface potential foul incidents for human review.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
          {!readOnly && !isRunning && (
            <button
              onClick={handleStartClick}
              disabled={starting || !match?.video}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50 transition"
            >
              {starting ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
              {job ? (isCancelled ? "Restart Foul Review" : "Re-run Foul Review") : "Run Foul Review"}
            </button>
          )}
          </div>
        </div>
      </SectionCard>

      {/* ── Error ── */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-4 py-2 text-sm text-red-700 dark:text-red-400">
          <AlertTriangle size={15} />
          {error}
          <button onClick={() => setError("")} className="ml-auto text-red-400 hover:text-red-600">&times;</button>
        </div>
      )}

      {/* ── Running ── */}
      {isRunning && (
        <SectionCard>
          <div className="flex flex-col items-center gap-4 py-6">
            <div className="relative flex items-center justify-center">
              <Loader2 size={48} className="animate-spin text-amber-400 opacity-30" />
              <span className="absolute text-xl font-bold text-slate-800 dark:text-slate-100">{job.progress || 0}%</span>
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {job.stage_label || job.step_message || "Initialising pipeline"}
            </p>
            <div className="w-full max-w-sm">
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="h-2 rounded-full bg-amber-500 transition-all duration-500" style={{ width: `${job.progress || 0}%` }} />
              </div>
            </div>
            {job.total_items > 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{job.processed_items} / {job.total_items} processed</p>
            )}
            <p className="text-xs text-slate-400 dark:text-slate-500">{formatEta(job.eta_seconds)}</p>
            <button
              onClick={() => setShowCancelModal(true)}
              disabled={cancelling}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50 transition"
            >
              {cancelling ? <Loader2 size={13} className="animate-spin" /> : <StopCircle size={13} />}
              {cancelling ? "Cancelling…" : "Cancel Review"}
            </button>
          </div>
        </SectionCard>
      )}

      {/* ── Cancel Confirmation Modal ── */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-800 p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Cancel foul review</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              This will stop the current foul review run. Incomplete results will not be published.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowCancelModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                Keep Running
              </button>
              <button
                onClick={handleCancel}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 transition"
              >
                Cancel Review
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Rerun Confirmation Modal ── */}
      {showRerunModal && (() => {
        const reviewedCount = candidates.filter(c => c.review_status !== "unreviewed").length;
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-800 p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Re-run foul review?</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              A new analysis will be performed on the full match video.
              The current results (Run #{job.id}) will be kept until the new run completes,
              then the UI will display only the latest run's candidates.
            </p>
            {reviewedCount > 0 && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2">
                <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  You have <strong>{reviewedCount}</strong> reviewed candidate{reviewedCount !== 1 ? "s" : ""}. 
                  Their review decisions will not carry over to the new run.
                </p>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowRerunModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleStart}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 transition"
              >
                Re-run Analysis
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── Cancelled ── */}
      {isCancelled && (
        <SectionCard>
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex items-center gap-2">
              <Ban size={18} className="text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Foul review cancelled</p>
            </div>
            {(job.processed_items > 0 || job.total_items > 0) && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Processed {job.processed_items} of {job.total_items} candidate windows before cancellation
              </p>
            )}
            <button
              onClick={handleStartClick}
              disabled={starting || !match?.video}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50 transition"
            >
              {starting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
              Restart Foul Review
            </button>
          </div>
        </SectionCard>
      )}

      {/* ── Failed ── */}
      {isFailed && (
        <SectionCard>
          <div className="flex items-start gap-3 py-2">
            <XCircle size={18} className="mt-0.5 text-red-500 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-700 dark:text-red-400">Foul review failed</p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{job.error_message || "An unknown error occurred."}</p>
            </div>
          </div>
        </SectionCard>
      )}

      {hasWorkspace && (
        <>
          {/* Compact KPI strip (AI review only) */}
          {isCompleted && (
            <div className="grid gap-2 sm:grid-cols-3">
              <KpiChip icon={Hash} label="Candidates" value={job.candidates_count} color="blue" />
              <KpiChip icon={AlertTriangle} label="Potential Fouls" value={job.fouls_count} color="amber" />
              <KpiChip
                icon={TrendingUp}
                label="Peak Foul Score"
                value={
                  candidates.length > 0
                    ? `${(Math.max(...candidates.filter(r => r.prob_foul != null).map(r => r.prob_foul)) * 100).toFixed(0)}%`
                    : "N/A"
                }
                color="emerald"
              />
            </div>
          )}

          {/* Run metadata */}
          {isCompleted && job.completed_at && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-600/60 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle size={10} />
                Latest Run
              </span>
              <span className="flex items-center gap-1">
                <Clock size={11} />
                {new Date(job.completed_at).toLocaleString()}
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-semibold">Run #{job.id}</span>
              <span className="text-slate-300">|</span>
              <span>Window {job.window_s}s · Stride {job.stride_s}s · Threshold {job.threshold}</span>
              {candidates.length > 0 && (
                <>
                  <span className="text-slate-300">|</span>
                  <span>{candidates.filter(c => c.review_status !== "unreviewed").length}/{candidates.length} reviewed</span>
                </>
              )}
            </div>
          )}

          {/* ── Two-column workspace ── */}
          <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5 items-start">
            {/* Left: Candidate Browser */}
            <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 shadow-md lg:h-[calc(100vh-260px)] lg:min-h-[480px]">
              {/* Browser header */}
              <div className="border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-slate-50 dark:from-slate-800 to-white dark:to-slate-800 px-4 py-3">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <Search size={14} className="text-slate-400" />
                  Incident Browser
                </h3>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  {candidates.length > 0 && `${candidates.length} AI candidates`}
                  {candidates.length > 0 && liveIncidents.length > 0 && " · "}
                  {liveIncidents.length > 0 && `${liveIncidents.length} live imported`}
                  {candidates.length === 0 && liveIncidents.length === 0 && "No incidents yet"}
                </p>
              </div>

              {/* Controls (only when AI candidates exist) */}
              {candidates.length > 0 && (
              <div className="border-b border-slate-200 px-3 py-2.5 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ["all", "All", candidates.length],
                    ["fouls", "Fouls", candidates.filter(c => c.predicted_label === "foul").length],
                    ["reviewed", "Reviewed", candidates.filter(c => c.review_status !== "unreviewed").length],
                    ["unreviewed", "Open", candidates.filter(c => c.review_status === "unreviewed").length],
                  ].map(([key, label, count]) => (
                    <button
                      key={key}
                      onClick={() => setFilter(key)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        filter === key
                          ? "bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 shadow-sm"
                          : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600"
                      }`}
                    >
                      {label} <span className="opacity-60">{count}</span>
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                  >
                    <option value="probability">By Probability</option>
                    <option value="time">By Time</option>
                  </select>
                  <div className="relative flex-1">
                    <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search incidents..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 py-1 pl-7 pr-2.5 text-[11px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                    />
                  </div>
                </div>
              </div>
              )}

              {/* Scrollable incident list */}
              <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
                {/* ── Imported Live Incidents (shown first for visibility) ── */}
                {liveIncidents.length > 0 && (
                  <>
                  <div className="flex items-center gap-2 px-2 pt-1 pb-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 dark:bg-blue-900/40 px-2.5 py-1 text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider shadow-sm">
                      <Film size={10} /> Live Imported
                    </span>
                    <div className="flex-1 h-px bg-gradient-to-r from-blue-200 dark:from-blue-700 to-transparent" />
                  </div>
                  <CandidateGroup
                    label="Imported from Live"
                    count={liveIncidents.length}
                    defaultOpen
                    color="blue"
                  >
                    {liveIncidents.map((inc, i) => (
                      <LiveIncidentRow
                        key={inc.id}
                        ref={selectedId === inc.id && selectedSource === "live" ? selectedRowRef : null}
                        incident={inc}
                        rank={i + 1}
                        selected={selectedId === inc.id && selectedSource === "live"}
                        onSelect={() => selectLiveIncident(inc.id)}
                      />
                    ))}
                  </CandidateGroup>
                  </>
                )}

                {/* ── AI Candidates (paginated) ── */}
                {candidates.length > 0 && (
                  <>
                  <div className="flex items-center gap-2 px-2 pt-3 pb-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-900/40 px-2.5 py-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider shadow-sm">
                      <Shield size={10} /> AI Review
                    </span>
                    <div className="flex-1 h-px bg-gradient-to-r from-amber-200 dark:from-amber-700 to-transparent" />
                  </div>
                {filteredCandidates.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">No candidates match filters.</p>
                ) : (
                  <>
                    {foulCandidates.length > 0 && (
                      <CandidateGroup
                        label="Potential Fouls"
                        count={foulCandidates.length}
                        defaultOpen
                        color="amber"
                      >
                        {foulCandidates.slice(0, foulPageSize).map((c, i) => (
                          <CompactRow
                            key={c.id}
                            ref={selectedId === c.id ? selectedRowRef : null}
                            candidate={c}
                            rank={i + 1}
                            selected={selectedId === c.id}
                            reviewStatus={c.review_status}
                            onSelect={() => selectAiCandidate(c.id)}
                          />
                        ))}
                        {foulCandidates.length > foulPageSize && (
                          <button
                            onClick={() => setFoulPageSize(s => s + AI_PAGE_SIZE)}
                            className="w-full rounded-lg py-2 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition"
                          >
                            Show more ({foulCandidates.length - foulPageSize} remaining)
                          </button>
                        )}
                      </CandidateGroup>
                    )}
                    {otherCandidates.length > 0 && (
                      <CandidateGroup
                        label="Other Candidates"
                        count={otherCandidates.length}
                        defaultOpen={otherCandidates.length <= 5 || showOther}
                        color="slate"
                        toggleHint={
                          !showOther && otherCandidates.length > 5
                            ? `Show ${otherCandidates.length} lower-confidence`
                            : null
                        }
                        onForceOpen={() => setShowOther(true)}
                      >
                        {otherCandidates.slice(0, otherPageSize).map((c, i) => (
                          <CompactRow
                            key={c.id}
                            ref={selectedId === c.id ? selectedRowRef : null}
                            candidate={c}
                            rank={foulCandidates.length + i + 1}
                            selected={selectedId === c.id}
                            reviewStatus={c.review_status}
                            onSelect={() => selectAiCandidate(c.id)}
                          />
                        ))}
                        {otherCandidates.length > otherPageSize && (
                          <button
                            onClick={() => setOtherPageSize(s => s + AI_PAGE_SIZE)}
                            className="w-full rounded-lg py-2 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition"
                          >
                            Show more ({otherCandidates.length - otherPageSize} remaining)
                          </button>
                        )}
                      </CandidateGroup>
                    )}
                  </>
                )}
                  </>
                )}

                {/* No incidents at all in browser */}
                {filteredCandidates.length === 0 && liveIncidents.length === 0 && (
                  <p className="py-8 text-center text-xs text-slate-400">No incidents found.</p>
                )}
              </div>

              {/* Footer */}
              <div className="border-t border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 px-3 py-2">
                <p className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                  <Info size={10} className="shrink-0" />
                  {candidates.length > 0 && liveIncidents.length > 0
                    ? `${candidates.length} AI · ${liveIncidents.length} live imported`
                    : candidates.length > 0 ? "AI suggestions — not official decisions"
                    : liveIncidents.length > 0 ? `${liveIncidents.length} imported from live`
                    : "No incidents found"}
                </p>
              </div>
            </div>

            {/* Right: Review Panel */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 shadow-md overflow-hidden">
              {selectedCandidate ? (
                <ReviewPanel
                  candidate={selectedCandidate}
                  matchVideoUrl={match?.video}
                  analytics={analytics}
                  onReviewAction={handleReviewAction}
                  onOpenInMatchVideo={onOpenInMatchVideo}
                  readOnly={readOnly}
                />
              ) : selectedLiveInc ? (
                <LiveIncidentReviewPanel
                  incident={selectedLiveInc}
                  matchVideoUrl={match?.video}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-4 py-24 text-center px-8">
                  <div className="rounded-full bg-slate-100 dark:bg-slate-700 p-4 ring-4 ring-slate-50 dark:ring-slate-800">
                    <Shield size={32} className="text-slate-300 dark:text-slate-600" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">Select an incident to review</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Choose an incident from the browser panel to view details</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ── Empty state ── */}
      {!job && liveIncidents.length === 0 && (
        <SectionCard>
          <div className="flex flex-col items-center gap-4 py-14 text-center">
            <div className="rounded-full bg-slate-100 dark:bg-slate-700 p-4 ring-4 ring-slate-50 dark:ring-slate-800">
              <Shield size={40} className="text-slate-300 dark:text-slate-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                No foul review run yet
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                Click <strong>Run Foul Review</strong> above to start the AI-powered foul detection.
              </p>
            </div>
          </div>
        </SectionCard>
      )}

      <SubscriptionGateModal {...gateModal} />
    </>
  );
}

/* ── KPI Chip (compact summary) ── */
function KpiChip({ icon: Icon, label, value, color }) {
  const cls = {
    blue: "bg-gradient-to-br from-blue-50 to-blue-100/60 dark:from-blue-900/30 dark:to-blue-900/20 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/50 ring-1 ring-blue-100 dark:ring-blue-900/50",
    amber: "bg-gradient-to-br from-amber-50 to-amber-100/60 dark:from-amber-900/30 dark:to-amber-900/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50 ring-1 ring-amber-100 dark:ring-amber-900/50",
    emerald: "bg-gradient-to-br from-emerald-50 to-emerald-100/60 dark:from-emerald-900/30 dark:to-emerald-900/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50 ring-1 ring-emerald-100 dark:ring-emerald-900/50",
  };
  const iconBg = {
    blue: "bg-blue-100 dark:bg-blue-900/40",
    amber: "bg-amber-100 dark:bg-amber-900/40",
    emerald: "bg-emerald-100 dark:bg-emerald-900/40",
  };
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 ${cls[color] || cls.blue}`}>
      <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${iconBg[color] || iconBg.blue} shrink-0`}>
        <Icon size={18} className="opacity-60" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-medium opacity-60 leading-none uppercase tracking-wider">{label}</p>
        <p className="text-lg font-extrabold leading-tight mt-0.5">{value}</p>
      </div>
    </div>
  );
}

/* ── Collapsible Group ── */
function CandidateGroup({ label, count, defaultOpen, color, toggleHint, onForceOpen, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const borderColor = color === "amber" ? "border-amber-200 dark:border-amber-800/50" : color === "blue" ? "border-blue-200 dark:border-blue-800/50" : "border-slate-200 dark:border-slate-600/60";
  const dotColor = color === "amber" ? "bg-amber-400" : color === "blue" ? "bg-blue-400" : "bg-slate-300 dark:bg-slate-500";
  const headerBg = color === "amber" ? "hover:bg-amber-50/50 dark:hover:bg-amber-900/20" : color === "blue" ? "hover:bg-blue-50/50 dark:hover:bg-blue-900/20" : "hover:bg-slate-50/80 dark:hover:bg-slate-700/50";

  return (
    <div className={`rounded-lg border ${borderColor} mb-2 overflow-hidden`}>
      <button
        onClick={() => { setOpen(o => !o); if (toggleHint && !open && onForceOpen) onForceOpen(); }}
        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] font-semibold text-slate-600 dark:text-slate-300 ${headerBg} transition`}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className={`inline-block h-2 w-2 rounded-full ${dotColor}`} />
        {label}
        <span className="ml-auto rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">{count}</span>
      </button>
      {!open && toggleHint && (
        <button
          onClick={() => { setOpen(true); if (onForceOpen) onForceOpen(); }}
          className="w-full px-3 pb-2 text-left text-[11px] text-blue-600 hover:text-blue-700 font-medium"
        >
          {toggleHint}
        </button>
      )}
      {open && <div className="px-1.5 pb-1.5 space-y-0.5">{children}</div>}
    </div>
  );
}

/* ── Compact Candidate Row ── */
const statusIcons = {
  confirmed_foul: <AlertTriangle size={10} className="text-amber-500" />,
  false_positive: <Ban size={10} className="text-red-400" />,
  reviewed: <Eye size={10} className="text-blue-500" />,
};

const CompactRow = forwardRef(function CompactRow({ candidate, rank, selected, reviewStatus, onSelect }, ref) {
  const isFoul = candidate.predicted_label === "foul";
  const prob = candidate.prob_foul;
  const probPct = prob != null ? (prob * 100).toFixed(0) : "—";
  const isReviewed = reviewStatus && reviewStatus !== "unreviewed";

  return (
    <div
      ref={ref}
      onClick={onSelect}
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-all cursor-pointer group ${
        selected
          ? "bg-blue-600 text-white shadow-md ring-1 ring-blue-700/20"
          : "hover:bg-slate-50 dark:hover:bg-slate-700 hover:shadow-sm"
      }`}
    >
      <span className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold shrink-0 ${
        selected ? "bg-blue-500 text-white" : "bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 ring-1 ring-amber-200 dark:ring-amber-700"
      }`}>
        {rank}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`text-xs font-semibold truncate ${selected ? "text-white" : "text-slate-700 dark:text-slate-200"}`}>
            {candidate.incident_id || `#${rank}`}
          </span>
          {!selected && (
            <span className={`inline-block rounded-md px-1.5 py-0.5 text-[9px] font-bold leading-tight ${
              isFoul ? "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300" : "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300"
            }`}>
              {isFoul ? "FOUL" : "OK"}
            </span>
          )}
        </div>
        <p className={`text-[10px] leading-tight mt-0.5 ${selected ? "text-blue-200" : "text-slate-400 dark:text-slate-500"}`}>
          {formatTime(candidate.start_time_s)} – {formatTime(candidate.end_time_s)}
        </p>
      </div>
      <span className={`text-xs font-bold tabular-nums shrink-0 ${
        selected ? "text-white" : isFoul ? "text-amber-600 dark:text-amber-400" : "text-slate-500 dark:text-slate-400"
      }`}>{probPct}%</span>
      <div className="shrink-0 w-4">
        {isReviewed && !selected ? (statusIcons[reviewStatus] || <Check size={11} className="text-green-500" />) : null}
        {isReviewed && selected ? <Check size={11} className="text-blue-200" /> : null}
      </div>
    </div>
  );
});

/* ── Review Panel (right column) ── */
function ReviewPanel({ candidate, matchVideoUrl, analytics, onReviewAction, onOpenInMatchVideo, readOnly = false }) {
  const [clipError, setClipError] = useState(false);
  const [copiedTs, setCopiedTs] = useState(false);
  const [note, setNote] = useState(candidate.reviewer_note || "");
  const [savingNote, setSavingNote] = useState(false);
  const [savingStatus, setSavingStatus] = useState(null);
  const prevCandidateId = useRef(candidate.id);
  const playerRef = useRef(null);
  const isFoul = candidate.predicted_label === "foul";

  // ── Video source resolution ──────────────────────────────────────
  const clipUrl = candidate.review_clip_url || candidate.clip_url;
  const canPlayClip = clipUrl && !clipError;
  const canFallback = matchVideoUrl && candidate.start_time_s != null;
  const sourceType = canPlayClip
    ? (candidate.review_clip_url ? "review_clip" : "clip")
    : canFallback ? "fallback" : "none";
  const effectiveUrl = canPlayClip ? clipUrl : canFallback ? matchVideoUrl : null;
  const effectiveEnd = canPlayClip ? null : (canFallback && candidate.end_time_s != null) ? candidate.end_time_s + 1 : null;

  // ── Single source of truth for all timing ───────────────────────
  // AI candidate window — what the model scored (match-relative)
  const aiStart = candidate.start_time_s;
  const aiEnd = candidate.end_time_s;
  const aiDuration = candidate.duration_s;
  // Review clip window — what the player is showing (match-relative)
  const rcStart = candidate.review_clip_start_s ?? null;
  const rcEnd = candidate.review_clip_end_s ?? null;
  const rcDuration = rcStart != null && rcEnd != null ? rcEnd - rcStart : null;
  // Clip-relative offset where the AI candidate starts inside the review clip
  const candidateOffsetInClip = rcStart != null && aiStart != null ? aiStart - rcStart : null;
  // Full-match anchor = AI candidate start (canonical jump point)
  const anchorTime = aiStart;

  // ── Default playback position ───────────────────────────────────
  // For review clips: start 1s before the AI candidate window within the clip
  // so the user lands right at the important moment with a tiny bit of context.
  const effectiveStart = canPlayClip
    ? (candidateOffsetInClip != null ? Math.max(0, candidateOffsetInClip - 1) : 0)
    : canFallback ? Math.max(0, candidate.start_time_s - 1) : 0;

  // ── Reset on candidate change ────────────────────────────────────
  useEffect(() => {
    if (prevCandidateId.current !== candidate.id) {
      setClipError(false);
      prevCandidateId.current = candidate.id;
    }
  }, [candidate.id]);
  useEffect(() => { setNote(candidate.reviewer_note || ""); }, [candidate.id]);

  const handleReSeek = useCallback(() => { playerRef.current?.reSeek(); }, []);

  const handleCopyTimestamp = () => {
    const ts = `${formatTime(aiStart)} – ${formatTime(aiEnd)}`;
    navigator.clipboard?.writeText(ts);
    setCopiedTs(true);
    setTimeout(() => setCopiedTs(false), 1500);
  };

  const reviewStatusConfig = {
    confirmed_foul: { label: "Confirmed Foul", cls: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700", dot: "bg-amber-500" },
    false_positive: { label: "False Positive", cls: "bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800", dot: "bg-red-500" },
    reviewed: { label: "Reviewed", cls: "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800", dot: "bg-blue-500" },
    unreviewed: { label: "Unreviewed", cls: "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-600", dot: "bg-slate-300 dark:bg-slate-500" },
  };
  const currentReviewCfg = reviewStatusConfig[candidate.review_status] || reviewStatusConfig.unreviewed;

  return (
    <div className="flex flex-col">

      {/* ── Header: ID · score · prediction · review status ── */}
      <div className="border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-amber-50/40 dark:from-amber-900/20 to-white dark:to-slate-800 px-5 py-4 space-y-3">
        {/* Row 1: identity + score + labels */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-semibold ${currentReviewCfg.cls}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${currentReviewCfg.dot}`} />
            {currentReviewCfg.label}
          </span>
          <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
            isFoul ? "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800" : "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
          }`}>
            {isFoul ? "Potential Foul" : "No Foul"}
          </span>
          {candidate.prob_foul != null && (
            <span className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              isFoul ? "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800" : "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
            }`}>
              <TrendingUp size={10} />
              {(candidate.prob_foul * 100).toFixed(0)}% probability
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/60 dark:bg-amber-900/30 px-2 py-0.5 text-[9px] font-medium text-amber-600 dark:text-amber-400">
            <Shield size={8} /> {candidate.incident_id || "AI"}
          </span>
        </div>

        {/* Row 2: explicit timing breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {/* AI candidate window */}
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-900/20 px-3 py-2">
            <Timer size={12} className="text-amber-500 mt-0.5 shrink-0" />
            <div className="min-w-0 text-[11px]">
              <p className="font-bold text-amber-700 dark:text-amber-300 leading-none mb-0.5">AI Candidate Window</p>
              <p className="font-mono text-amber-900 dark:text-amber-200">
                {formatTime(aiStart)} – {formatTime(aiEnd)}
                {aiDuration != null && <span className="ml-1 text-amber-500 font-sans">({aiDuration.toFixed(1)}s)</span>}
              </p>
              <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">Model-scored window (match time)</p>
            </div>
          </div>

          {/* Review clip / fallback window */}
          {sourceType === "review_clip" ? (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-900/20 px-3 py-2">
              <Film size={12} className="text-emerald-500 mt-0.5 shrink-0" />
              <div className="min-w-0 text-[11px]">
                <p className="font-bold text-emerald-700 dark:text-emerald-300 leading-none mb-0.5">Review Clip</p>
                {rcStart != null && rcEnd != null ? (
                  <p className="font-mono text-emerald-900 dark:text-emerald-200">
                    {formatTime(rcStart)} – {formatTime(rcEnd)}
                    {rcDuration != null && <span className="ml-1 text-emerald-500 font-sans">({rcDuration.toFixed(1)}s)</span>}
                  </p>
                ) : (
                  <p className="text-emerald-700 dark:text-emerald-300">Clip available</p>
                )}
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {candidateOffsetInClip != null
                    ? `Incident at ${formatTime(candidateOffsetInClip)} in clip · clip time ≠ match time`
                    : "Clip time ≠ match time"}
                </p>
              </div>
            </div>
          ) : sourceType === "clip" ? (
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-600/60 bg-slate-50 dark:bg-slate-700 px-3 py-2">
              <Film size={12} className="text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
              <div className="min-w-0 text-[11px]">
                <p className="font-bold text-slate-600 dark:text-slate-300 leading-none mb-0.5">Model Clip</p>
                <p className="font-mono text-slate-700 dark:text-slate-200">
                  {formatTime(aiStart)} – {formatTime(aiEnd)}
                </p>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Clip time ≠ match time</p>
              </div>
            </div>
          ) : sourceType === "fallback" ? (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 dark:border-blue-800/50 bg-blue-50/60 dark:bg-blue-900/20 px-3 py-2">
              <Film size={12} className="text-blue-500 mt-0.5 shrink-0" />
              <div className="min-w-0 text-[11px]">
                <p className="font-bold text-blue-700 dark:text-blue-300 leading-none mb-0.5">Full Match</p>
                <p className="font-mono text-blue-800 dark:text-blue-200">Anchor at {formatTime(anchorTime)}</p>
                <p className="text-[10px] text-blue-600 dark:text-blue-400 mt-0.5">Player shows match time directly</p>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="px-5 py-4 space-y-4">
        {/* ── Video ── */}
        <div>
          {effectiveUrl ? (
            <div className="relative overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-slate-200 dark:ring-slate-700" data-foul-video>
              <StableClipPlayer
                ref={playerRef}
                videoUrl={effectiveUrl}
                startTime={effectiveStart}
                endTime={effectiveEnd}
                incidentId={candidate.id}
                maxHeight={320}
                onSourceError={() => setClipError(true)}
              />
              <VideoOverlay
                sourceType={sourceType}
                aiStart={aiStart}
                aiEnd={aiEnd}
                rcStart={rcStart}
                rcEnd={rcEnd}
                probFoul={candidate.prob_foul}
                candidateOffsetInClip={candidateOffsetInClip}
                aiDuration={aiDuration}
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-700/50 py-12">
              <Film size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-400 dark:text-slate-500 text-center px-4">
                {clipError && !canFallback
                  ? "Unable to load clip or full match video"
                  : "No video available for this candidate"}
              </p>
              {onOpenInMatchVideo && anchorTime != null && (
                <button
                  onClick={() => onOpenInMatchVideo(candidate)}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 transition"
                >
                  <Film size={12} />
                  Jump to {formatTime(anchorTime)} in Full Match
                </button>
              )}
            </div>
          )}

          {/* Clip timeline bar — shows where the AI window falls inside the review clip */}
          {sourceType === "review_clip" && rcDuration != null && rcDuration > 0 && candidateOffsetInClip != null && aiDuration != null && (
            <div className="mt-2 space-y-0.5">
              <div className="flex items-center justify-between text-[9px] text-slate-400">
                <span>0:00</span>
                <span className="text-amber-600 font-semibold flex items-center gap-0.5">
                  <Timer size={9} />
                  AI window {formatTime(candidateOffsetInClip)}–{formatTime(candidateOffsetInClip + aiDuration)}
                </span>
                <span>{formatTime(rcDuration)}</span>
              </div>
              <div className="relative h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="absolute top-0 h-full rounded-full bg-amber-400 shadow-sm"
                  style={{
                    left: `${Math.max(0, (candidateOffsetInClip / rcDuration) * 100)}%`,
                    width: `${Math.min(100, (aiDuration / rcDuration) * 100)}%`,
                  }}
                />
              </div>
              <p className="text-[9px] text-amber-500 text-center">Amber = AI window within this clip</p>
            </div>
          )}

          {/* Re-seek control for fallback mode */}
          {sourceType === "fallback" && effectiveUrl && (
            <div className="flex justify-end mt-1.5">
              <button
                onClick={handleReSeek}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-600 transition"
              >
                <RotateCcw size={10} />
                Re-seek to {formatTime(anchorTime)}
              </button>
            </div>
          )}
        </div>

        {/* ── Scores ── */}
        <div className="grid grid-cols-2 gap-2">
          <MetricCard
            label="Foul Probability"
            value={candidate.prob_foul != null ? `${(candidate.prob_foul * 100).toFixed(1)}%` : "N/A"}
            accent={isFoul ? "amber" : "slate"}
          />
          <MetricCard
            label="No-Foul Probability"
            value={candidate.prob_no_foul != null ? `${(candidate.prob_no_foul * 100).toFixed(1)}%` : "N/A"}
            accent="slate"
          />
        </div>

        {/* ── Actions ── */}
        <div className="flex flex-wrap items-center gap-2">
          {onOpenInMatchVideo && anchorTime != null && (
            <button
              onClick={() => onOpenInMatchVideo(candidate)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition"
            >
              <Film size={13} /> Jump to {formatTime(anchorTime)} in Full Match
            </button>
          )}
          {anchorTime != null && (
            <button
              onClick={handleCopyTimestamp}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-600 transition"
            >
              {copiedTs ? <Check size={12} className="text-green-500" /> : <Copy size={12} />}
              {copiedTs ? "Copied" : "Copy Match Times"}
            </button>
          )}
        </div>

        {/* ── Review Decision ── */}
        {!readOnly && (
        <div className="border-t border-slate-100 dark:border-slate-700 pt-4">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2.5">Review Decision</p>
          <div className="flex flex-wrap gap-2">
            {[
              { status: "confirmed_foul", label: "Confirm Foul", icon: AlertTriangle, activeClass: "border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 shadow-sm ring-1 ring-amber-200 dark:ring-amber-800", hoverClass: "hover:border-amber-300 hover:bg-amber-50/50 dark:hover:border-amber-700 dark:hover:bg-amber-900/20" },
              { status: "false_positive", label: "False Positive", icon: Ban, activeClass: "border-red-400 dark:border-red-600 bg-red-50 dark:bg-red-900/40 text-red-800 dark:text-red-300 shadow-sm ring-1 ring-red-200 dark:ring-red-800", hoverClass: "hover:border-red-300 hover:bg-red-50/50 dark:hover:border-red-700 dark:hover:bg-red-900/20" },
              { status: "reviewed", label: "Reviewed", icon: Eye, activeClass: "border-blue-400 dark:border-blue-600 bg-blue-50 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 shadow-sm ring-1 ring-blue-200 dark:ring-blue-800", hoverClass: "hover:border-blue-300 hover:bg-blue-50/50 dark:hover:border-blue-700 dark:hover:bg-blue-900/20" },
            ].map(({ status, label, icon: Icon, activeClass, hoverClass }) => {
              const isActive = candidate.review_status === status;
              return (
                <button
                  key={status}
                  disabled={savingStatus === status}
                  onClick={async () => {
                    setSavingStatus(status);
                    const newStatus = isActive ? "unreviewed" : status;
                    await onReviewAction(candidate.id, newStatus);
                    setSavingStatus(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                    isActive ? activeClass : `border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 ${hoverClass}`
                  }`}
                >
                  {savingStatus === status ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />}
                  {label}
                </button>
              );
            })}
          </div>
          {candidate.review_status !== "unreviewed" && candidate.reviewed_by_username && (
            <p className="mt-2 text-[10px] text-slate-400">
              Reviewed by {candidate.reviewed_by_username}
              {candidate.reviewed_at && ` · ${new Date(candidate.reviewed_at).toLocaleString()}`}
            </p>
          )}
        </div>
        )}

        {/* ── Reviewer Note ── */}
        {!readOnly && (
        <div className="border-t border-slate-100 dark:border-slate-700 pt-4">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Note</p>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={2}
            placeholder="Add notes…"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-400/40 focus:border-blue-300 resize-none transition"
          />
          <button
            disabled={savingNote || note === (candidate.reviewer_note || "")}
            onClick={async () => {
              setSavingNote(true);
              await onReviewAction(candidate.id, undefined, note);
              setSavingNote(false);
            }}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-600 transition disabled:opacity-40"
          >
            {savingNote ? <Loader2 size={12} className="animate-spin" /> : <MessageSquare size={12} />}
            Save Note
          </button>
        </div>
        )}

        {/* ── Mini Pitch ── */}
        <div className="border-t border-slate-100 dark:border-slate-700 pt-4">
          <IncidentMiniPitch analytics={analytics} candidate={candidate} compact />
        </div>
      </div>
    </div>
  );
}

/* ── Video Overlay ── */
function VideoOverlay({ sourceType, aiStart, aiEnd, rcStart, rcEnd, probFoul, candidateOffsetInClip, aiDuration }) {
  const sourceLabel = sourceType === "review_clip" ? "Review Clip"
    : sourceType === "fallback" ? "Full Match"
    : "Model Clip";
  const sourceCls = sourceType === "review_clip" ? "text-emerald-300"
    : sourceType === "fallback" ? "text-blue-300"
    : "text-amber-300";

  // For review clip: show clip-relative AI times (matches what the player scrubber shows)
  // For others: show match-relative times
  const showClipRelative = sourceType === "review_clip" && candidateOffsetInClip != null && aiDuration != null;
  const clipRelEnd = showClipRelative ? candidateOffsetInClip + aiDuration : null;

  return (
    <div className="absolute inset-0 pointer-events-none rounded-xl z-10">
      {/* Top-left: source label + AI incident position */}
      <div className="absolute top-2.5 left-2.5 flex flex-col gap-1">
        <div className={`flex items-center gap-1.5 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm shadow-lg ${sourceCls}`}>
          <Film size={11} />
          {sourceLabel}
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-mono text-amber-300 backdrop-blur-sm shadow-lg">
          <Timer size={10} />
          {showClipRelative ? (
            <>
              <span className="font-sans text-[9px] opacity-70 mr-0.5">AI window in clip:</span>
              {formatTime(candidateOffsetInClip)}–{formatTime(clipRelEnd)}
            </>
          ) : (
            <>
              <span className="font-sans text-[9px] opacity-70 mr-0.5">AI</span>
              {formatTime(aiStart)}–{formatTime(aiEnd)}
            </>
          )}
        </div>
      </div>
      {/* Top-right: foul score */}
      {probFoul != null && (
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-bold text-amber-300 backdrop-blur-sm shadow-lg">
          <span className="font-normal text-[9px] opacity-70">Foul</span>
          {(probFoul * 100).toFixed(0)}%
        </div>
      )}
    </div>
  );
}

/* ── Metric Card ── */
function MetricCard({ label, value, accent }) {
  const bg = accent === "amber" ? "bg-gradient-to-br from-amber-50 to-amber-100/40 dark:from-amber-900/30 dark:to-amber-900/20 border-amber-200 dark:border-amber-800/50" : "bg-gradient-to-br from-slate-50 to-white dark:from-slate-700/60 dark:to-slate-800 border-slate-200 dark:border-slate-500/50";
  const valueCls = accent === "amber" ? "text-amber-700 dark:text-amber-300" : "text-slate-800 dark:text-slate-100";
  return (
    <div className={`rounded-xl border ${bg} px-3 py-2.5 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700`}>
      <p className="text-[10px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider">{label}</p>
      <p className={`text-base font-bold ${valueCls} mt-0.5 tabular-nums`}>{value}</p>
    </div>
  );
}

/* ── Detail Item ── */
function DetailItem({ label, value }) {
  return (
    <div>
      <p className="text-[10px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider">{label}</p>
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mt-0.5">{value}</p>
    </div>
  );
}

/* ── Live Incident Row (for imported incidents in browser) ── */
const DECISION_STYLES = {
  foul: { icon: <AlertTriangle size={10} className="text-amber-500" />, badge: "bg-amber-100 text-amber-700", label: "FOUL" },
  no_foul: { icon: <CheckCircle size={10} className="text-emerald-500" />, badge: "bg-emerald-100 text-emerald-700", label: "OK" },
  dismissed: { icon: <Ban size={10} className="text-slate-400" />, badge: "bg-slate-100 text-slate-500", label: "DISMISSED" },
  pending: { icon: <Clock size={10} className="text-blue-400" />, badge: "bg-blue-100 text-blue-600", label: "PENDING" },
};

const LiveIncidentRow = forwardRef(function LiveIncidentRow({ incident, rank, selected, onSelect }, ref) {
  const decision = incident.review_decision || "pending";
  const style = DECISION_STYLES[decision] || DECISION_STYLES.pending;
  const hasScore = incident.ai_score != null;
  const scorePct = hasScore ? (incident.ai_score * 100).toFixed(0) : "—";

  return (
    <div
      ref={ref}
      onClick={onSelect}
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-all cursor-pointer group ${
        selected
          ? "bg-blue-600 text-white shadow-md ring-1 ring-blue-700/20"
          : "hover:bg-slate-50 dark:hover:bg-slate-700 hover:shadow-sm"
      }`}
    >
      <span className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold shrink-0 ${
        selected ? "bg-blue-500 text-white" : "bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 ring-1 ring-blue-200 dark:ring-blue-700"
      }`}>
        {rank}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`text-xs font-semibold truncate ${selected ? "text-white" : "text-slate-700 dark:text-slate-200"}`}>
            Incident #{incident.id}
          </span>
          {!selected && (
            <span className={`inline-block rounded-md px-1.5 py-0.5 text-[9px] font-bold leading-tight ${style.badge}`}>
              {style.label}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <p className={`text-[10px] leading-tight mt-0.5 ${selected ? "text-blue-200" : "text-slate-400 dark:text-slate-500"}`}>
            {incident.offset_seconds != null ? formatTime(incident.offset_seconds) : "—"}
          </p>
          {!selected && (
            <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 dark:bg-blue-900/40 px-1 py-0.5 text-[8px] font-bold text-blue-500 dark:text-blue-400">
              <Film size={7} /> LIVE
            </span>
          )}
        </div>
      </div>
      <span className={`text-xs font-bold tabular-nums shrink-0 ${selected ? "text-white" : "text-blue-600 dark:text-blue-400"}`}>{scorePct}%</span>
      <div className="shrink-0 w-4">
        {!selected && style.icon}
      </div>
    </div>
  );
});

/* ── Live Incident Review Panel (right column for imported incidents) ── */
function LiveIncidentReviewPanel({ incident, matchVideoUrl }) {
  const decision = incident.review_decision || "pending";
  const style = DECISION_STYLES[decision] || DECISION_STYLES.pending;
  const hasScore = incident.ai_score != null;
  const clipUrl = incident.clip_url;
  const canPlayClip = !!clipUrl;

  const SOURCE_BADGES = {
    live_import: { label: "Imported from Live", cls: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800" },
    trim_review: { label: "Trim Reviewed", cls: "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800" },
    manual: { label: "Manual", cls: "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600" },
  };
  const srcBadge = SOURCE_BADGES[incident.source_type] || SOURCE_BADGES.manual;

  const decisionBadges = {
    foul: { label: "Foul", cls: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700", dot: "bg-amber-500" },
    no_foul: { label: "No Foul", cls: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700", dot: "bg-emerald-500" },
    dismissed: { label: "Dismissed", cls: "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600", dot: "bg-slate-400 dark:bg-slate-500" },
    pending: { label: "Pending", cls: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800", dot: "bg-blue-400" },
  };
  const decBadge = decisionBadges[decision] || decisionBadges.pending;

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-blue-50/40 dark:from-blue-900/20 to-white dark:to-slate-800 px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-semibold ${decBadge.cls}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${decBadge.dot}`} />
            {decBadge.label}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10px] font-semibold ${srcBadge.cls}`}>
            <Film size={9} />
            {srcBadge.label}
          </span>
          {incident.ai_label && (
            <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
              incident.ai_label === "foul" ? "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800" : "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
            }`}>
              AI: {incident.ai_label === "foul" ? "Potential Foul" : "No Foul"}
            </span>
          )}
          {hasScore && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/30 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
              <TrendingUp size={10} />
              {(incident.ai_score * 100).toFixed(0)}% score
            </span>
          )}
        </div>
        {/* Timing */}
        {incident.offset_seconds != null && (
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 dark:border-blue-800/50 bg-blue-50/60 dark:bg-blue-900/20 px-3 py-2">
            <Timer size={12} className="text-blue-500 mt-0.5 shrink-0" />
            <div className="min-w-0 text-[11px]">
              <p className="font-bold text-blue-700 dark:text-blue-300 leading-none mb-0.5">Incident Time</p>
              <p className="font-mono text-blue-900 dark:text-blue-200">{formatTime(incident.offset_seconds)}</p>
              {incident.incident_timestamp && (
                <p className="text-[10px] text-blue-600 dark:text-blue-400 mt-0.5">
                  Wall clock: {new Date(incident.incident_timestamp).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-4 space-y-4">
        {/* Video */}
        <div>
          {canPlayClip ? (
            <div className="relative overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-slate-200 dark:ring-slate-700">
              <video src={clipUrl} controls className="w-full" style={{ maxHeight: 320 }} />
            </div>
          ) : matchVideoUrl && incident.offset_seconds != null ? (
            <div className="relative overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-slate-200 dark:ring-slate-700">
              <video src={`${matchVideoUrl}#t=${Math.max(0, incident.offset_seconds - 3)}`} controls className="w-full" style={{ maxHeight: 320 }} />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-700/50 py-12">
              <Film size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-400 dark:text-slate-500">No clip available</p>
            </div>
          )}
        </div>

        {/* AI Scores */}
        {hasScore && (
          <div className="grid grid-cols-2 gap-2">
            <MetricCard label="AI Foul Score" value={`${(incident.ai_score * 100).toFixed(1)}%`} accent={incident.ai_label === "foul" ? "amber" : "slate"} />
            <MetricCard label="Trigger Type" value={incident.trigger_type || "—"} accent="slate" />
          </div>
        )}

        {/* Clip duration + trim info */}
        {(incident.clip_duration_seconds || incident.trim_start_offset != null) && (
          <div className="grid grid-cols-2 gap-2">
            {incident.clip_duration_seconds && (
              <DetailItem label="Clip Duration" value={`${incident.clip_duration_seconds.toFixed(1)}s`} />
            )}
            {incident.trim_start_offset != null && (
              <DetailItem label="Trim" value={`${incident.trim_start_offset.toFixed(1)}s – ${(incident.trim_end_offset ?? 0).toFixed(1)}s`} />
            )}
          </div>
        )}

        {/* Review note */}
        {incident.review_note && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-600/60 bg-slate-50 dark:bg-slate-700 px-4 py-3">
            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">Review Note</p>
            <p className="text-sm text-slate-700 dark:text-slate-200">{incident.review_note}</p>
          </div>
        )}

        {/* Sync metadata */}
        <div className="flex flex-wrap gap-3 text-[10px] text-slate-400 dark:text-slate-500">
          {incident.imported_at && <span>Imported: {new Date(incident.imported_at).toLocaleString()}</span>}
          {incident.synced_at && <span>Last synced: {new Date(incident.synced_at).toLocaleString()}</span>}
        </div>
      </div>
    </div>
  );
}

