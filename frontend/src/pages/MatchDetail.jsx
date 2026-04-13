import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import { getMatch, deleteMatch, updateMatch, publishMatch, createPublicationRequest, transitionWorkflow } from "../api/matches";
import {
  startAnalysis,
  getAnalysisStatus,
  cancelAnalysis,
  getMatchAnalyses,
} from "../api/analysis";
import {
  Loader2,
  Trash2,
  AlertTriangle,
  ChevronRight,
  Lock,
  Globe,
  Eye,
  Radio,
  Calendar,
  Clock,
  Video,
  ChevronDown,
  ExternalLink,
  XCircle,
} from "lucide-react";
import { PageContainer } from "../components/ui";
import OverviewTab from "../components/match/OverviewTab";
import VideoTab from "../components/match/VideoTab";
import PlayersTab from "../components/match/PlayersTab";
import TacticalTab from "../components/match/TacticalTab";
import CalibrationTab from "../components/match/CalibrationTab";
import QualityTab from "../components/match/QualityTab";
import FoulReviewTab from "../components/match/FoulReviewTab";
import MatchEventsTab from "../components/match/MatchEventsTab";

import MatchSourceBadge from "../components/shared/MatchSourceBadge";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import useSubscriptionGate from "../hooks/useSubscriptionGate";
import { SubscriptionGateModal } from "../components/ui";
import { fromDateTimeLocalValue, toDateTimeLocalValue } from "../utils/format";

const ALL_TABS = [
  { key: "overview", label: "Overview" },
  { key: "video", label: "Video" },
  { key: "players", label: "Players" },
  { key: "tactical", label: "Tactical View" },
  { key: "calibration", label: "Calibration" },
  { key: "quality", label: "Quality" },
  { key: "fouls", label: "Foul Review" },
  { key: "events", label: "Match Events" },
];

// Role → allowed tab keys
const ROLE_TAB_FILTER = {
  competition_manager: ["overview"],
  team_manager: ["overview"],
  referee: ["overview"],
};

function getTabsForRole(roleName) {
  const allowed = ROLE_TAB_FILTER[roleName];
  if (!allowed) return ALL_TABS; // org_admin, analyst, system_owner → all tabs
  return ALL_TABS.filter((t) => allowed.includes(t.key));
}

export default function MatchDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { hasPermission, isSystemOwner } = useAccess();
  const { isPremium, isOrgAdmin, gate, gateModal } = useSubscriptionGate();
  const [searchParams] = useSearchParams();
  const [match, setMatch] = useState(null);
  const [job, setJob] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = searchParams.get("tab");
    const tabs = getTabsForRole(user?.role_name);
    return tabs.some(t => t.key === tabParam) ? tabParam : "overview";
  });
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState(null);
  const [matchTitle, setMatchTitle] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [videoSeekTo, setVideoSeekTo] = useState(null);
  const seekNonceRef = useRef(0);
  const [foulReviewContext, setFoulReviewContext] = useState(null);
  const [showPublish, setShowPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [requestingPub, setRequestingPub] = useState(false);
  const [pubRequested, setPubRequested] = useState(false);
  const [showPubPicker, setShowPubPicker] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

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
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      const code = err.response?.data?.code;
      setErrorCode(code || (status === 403 ? "forbidden" : status === 404 ? "not_found" : "error"));
      if (code === "not_assigned") {
        setError("You are not assigned to this fixture. Contact your competition manager.");
        if (err.response?.data?.match_title) setMatchTitle(err.response.data.match_title);
      } else if (status === 403) {
        setError("You don't have permission to view this match.");
      } else if (status === 404) {
        setError("Match not found.");
      } else {
        setError(detail || "Failed to load match.");
      }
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
    // Non-admin free users: block analysis entirely
    if (!isPremium && !isOrgAdmin) { gate("Analysis"); return; }
    setError("");
    try {
      const { data } = await startAnalysis(id);
      setJob(data);
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === "analysis_limit_reached") {
        gate("Analysis Runs");
        return;
      }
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
      navigate("/app/matches", { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to delete match.");
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleCancelFixture = async () => {
    setCancelling(true);
    try {
      await transitionWorkflow(id, "cancelled");
      setShowCancelConfirm(false);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to cancel fixture.");
    } finally {
      setCancelling(false);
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

  const handlePublish = async (payload) => {
    setPublishing(true);
    try {
      const { data } = await publishMatch(id, payload);
      setMatch(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update publication settings.");
    } finally {
      setPublishing(false);
    }
  };

  const canPublish = hasPermission("publish.manage") || isSystemOwner || user?.role_name === "competition_manager";
  const isCM = user?.role_name === "competition_manager";

  const isAnalystOwnDraft = user?.role_name === "analyst" && String(match?.uploaded_by) === String(user?.id) && !["finalized", "published"].includes(match?.status) && match?.visibility === "private";
  const canRequestPublic = isCM && match?.visibility !== "public" && !["finalized", "published"].includes(match?.status);

  const handleRequestPublication = async (requestedVis = "public") => {
    setRequestingPub(true);
    try {
      await createPublicationRequest(id, "Requesting visibility change.", requestedVis);
      setPubRequested(true);
      setShowPubPicker(false);
    } catch (err) {
      console.error("Publication request error:", err, "response:", err.response?.status, err.response?.data);
      setError(err.response?.data?.detail || `Failed to request publication. (${err.response?.status || err.message})`);
    } finally {
      setRequestingPub(false);
    }
  };

  // Error state — show instead of spinner
  if (error && !match) {
    return (
      <PageContainer>
        <div className="mx-auto max-w-md py-20 text-center">
          <AlertTriangle size={40} className="mx-auto mb-4 text-slate-400 dark:text-slate-500" />
          {matchTitle && (
            <p className="mb-2 text-base font-medium text-slate-500 dark:text-slate-400">{matchTitle}</p>
          )}
          <h2 className="text-lg font-semibold text-slate-700 dark:text-slate-200">{error}</h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {errorCode === "not_assigned"
              ? "Your competition manager needs to assign you to this fixture before you can access it."
              : errorCode === "not_found"
              ? "This match may have been deleted or doesn't exist in your organisation."
              : "Something went wrong loading this match."}
          </p>
          <button
            onClick={() => navigate("/app/matches")}
            className="mt-6 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 transition"
          >
            Back to Matches
          </button>
        </div>
      </PageContainer>
    );
  }

  if (!match) {
    return (
      <div className="flex h-full items-center justify-center py-20">
        <Loader2 size={32} className="animate-spin text-blue-600" />
      </div>
    );
  }

  const isRunning = job && ["pending", "running"].includes(job.status);
  const isCompleted = job?.status === "completed";
  const canStartLive = user?.role_name === "org_admin" && ["draft", "scheduled", "uploaded"].includes(match?.status) && (match?.source_type === "live" || match?.planned_source === "live");

  // Read-only mode: analyst/referee viewing an org match they're not assigned to,
  // or roles that should not access analysis features (CM, TM, referee)
  const viewOnlyRoles = ["competition_manager", "team_manager", "referee"];
  const readOnly = match.is_assigned === false || viewOnlyRoles.includes(user?.role_name);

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

  // Build playerLabels map from player_assignments so charts can show names
  const playerLabels = {};
  (match.player_assignments || []).forEach((pa) => {
    if (pa.player_name) {
      playerLabels[String(pa.track_id)] = {
        name: pa.player_name,
        jersey_number: pa.jersey_number || "",
      };
    }
  });

  return (
    <div className="flex h-full flex-col">
      {/* Sticky top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-slate-700/80 dark:bg-slate-800/95">
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb + actions */}
          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Link to="/app/dashboard" className="hover:text-blue-600">Dashboard</Link>
              <ChevronRight size={14} />
              <Link to="/app/matches" className="hover:text-blue-600">Matches</Link>
              <ChevronRight size={14} />
              <span className="font-medium text-slate-800 dark:text-slate-100 truncate max-w-[200px]">{match.title}</span>
            </div>
            <div className="flex items-center gap-2">
              <StatusChip status={match.status} />
              {["scheduled", "draft"].includes(match.status) && match.scheduled_kickoff && new Date(match.scheduled_kickoff) < new Date() && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 dark:bg-orange-900/30 px-2.5 py-0.5 text-xs font-semibold text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800/60">
                  <Clock size={12} /> Overdue
                </span>
              )}
              <MatchSourceBadge sourceType={match.source_type || "upload"} size="xs" />
              <CalibrationChip analytics={analytics} match={match} />
              {match.workflow_state === "cancelled" && (
                <span className="rounded-lg bg-rose-100 px-3 py-1 text-xs font-bold text-rose-600 dark:bg-rose-900/40 dark:text-rose-300">
                  Cancelled
                </span>
              )}
              {(teamNames.team_1 !== "Team 1" || teamNames.team_2 !== "Team 2") && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t1Color }} />
                  {teamNames.team_1}
                  <span className="text-slate-300 dark:text-slate-600 mx-0.5">vs</span>
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: t2Color }} />
                  {teamNames.team_2}
                </span>
              )}
              {/* Read-only badge for non-assigned analysts viewing org matches */}
              {readOnly && (
                <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                  <Eye size={12} className="mr-1 inline" />
                  Read Only
                </span>
              )}
              {canStartLive && (
                <button
                  onClick={() => navigate(`/app/live-control/${match.id}`)}
                  className="rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-900/30 flex items-center gap-1"
                  title="Start live session"
                >
                  <Radio size={13} />
                  Start Live
                </button>
              )}
              {/* Request Publication — analyst own drafts */}
              {!readOnly && isAnalystOwnDraft && !pubRequested && (
                <div className="relative">
                  <button
                    onClick={() => setShowPubPicker((v) => !v)}
                    disabled={requestingPub}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition disabled:opacity-50"
                  >
                    {requestingPub ? "Requesting…" : "Request Publication ▾"}
                  </button>
                  {showPubPicker && (
                    <div className="absolute right-0 top-full z-20 mt-1 w-44 rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800 overflow-hidden">
                      <button
                        onClick={() => handleRequestPublication("org_only")}
                        disabled={requestingPub}
                        className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700 transition"
                      >
                        <Eye size={12} className="text-blue-500" /> Request Org Only
                      </button>
                      <button
                        onClick={() => handleRequestPublication("public")}
                        disabled={requestingPub}
                        className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700 transition"
                      >
                        <Globe size={12} className="text-emerald-500" /> Request Public
                      </button>
                    </div>
                  )}
                </div>
              )}
              {!readOnly && isAnalystOwnDraft && pubRequested && (
                <span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Publication Requested
                </span>
              )}
              {/* Cancel button — CM: own draft/scheduled, org_admin: any draft/scheduled */}
              {["draft", "scheduled"].includes(match?.workflow_state) &&
                ["draft", "scheduled"].includes(match?.status) &&
                (user?.role_name === "org_admin" || user?.role_name === "system_owner" || user?.role_name === "competition_manager") && (
                <button
                  onClick={() => setShowCancelConfirm(true)}
                  disabled={cancelling || isRunning}
                  className="ml-2 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-700 dark:text-rose-400 dark:hover:bg-rose-900/30 flex items-center gap-1"
                  title="Cancel fixture"
                >
                  <XCircle size={13} />
                  {cancelling ? "Cancelling…" : "Cancel"}
                </button>
              )}
              {/* Delete button — role-specific rules:
                   org_admin/system_owner: always
                   competition_manager: own drafts only
                   analyst: own drafts only
                   referee/team_manager: never */}
              {(user?.role_name === "org_admin" || user?.role_name === "system_owner" ||
                (user?.role_name === "competition_manager" && match?.status === "draft") ||
                (user?.role_name === "analyst" && String(match?.uploaded_by) === String(user?.id) && match?.status === "draft")
              ) && (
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

          {/* ── Publish / Visibility Controls (org_admin only) ── */}
          {canPublish && (
            <div className="border-t border-slate-100 dark:border-slate-700/60">
              <button
                onClick={() => setShowPublish((v) => !v)}
                className="flex w-full items-center gap-2 px-1 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition"
              >
                <Globe size={13} />
                <span>
                  Visibility: <span className="font-semibold capitalize">{(match.visibility || "org_only").replace("_", " ")}</span>
                </span>
                {match.visibility === "public" && (
                  <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                    Public
                  </span>
                )}
                <ChevronDown size={13} className={`ml-auto transition ${showPublish ? "rotate-180" : ""}`} />
              </button>

              {showPublish && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 mb-2 dark:border-slate-700 dark:bg-slate-800/60 space-y-3">
                  {/* Visibility selector */}
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Visibility</label>
                    <div className="flex gap-1.5">
                      {[
                        { value: "private", label: "Private", icon: Lock, desc: "You only" },
                        { value: "org_only", label: "Org Only", icon: Eye, desc: "Your org" },
                        ...(!isCM ? [{ value: "public", label: "Public", icon: Globe, desc: "Everyone" }] : []),
                      ].map(({ value, label, icon: Icon, desc }) => (
                        <button
                          key={value}
                          onClick={() => handlePublish({ visibility: value })}
                          disabled={publishing}
                          className={`flex flex-1 flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs transition ${
                            match.visibility === value
                              ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-900/30 dark:text-blue-300"
                              : "border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-white dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700"
                          } disabled:opacity-50`}
                        >
                          <Icon size={14} />
                          <span className="font-semibold">{label}</span>
                          <span className="text-[10px] opacity-70">{desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* CM: Request Public button */}
                  {canRequestPublic && !pubRequested && (
                    <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-700/50 dark:bg-amber-900/20">
                      <div>
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Want this match public?</p>
                        <p className="text-[10px] text-amber-600 dark:text-amber-400">Send a request to the Org Admin</p>
                      </div>
                      <button
                        onClick={() => handleRequestPublication("public")}
                        disabled={requestingPub}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 transition disabled:opacity-50"
                      >
                        {requestingPub ? "Requesting…" : "Request Public"}
                      </button>
                    </div>
                  )}
                  {canRequestPublic && pubRequested && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-700/50 dark:bg-emerald-900/20">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Public visibility requested — awaiting Org Admin approval</p>
                    </div>
                  )}

                  {/* Scheduled Kickoff */}
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                      <Calendar size={11} className="inline mr-1" />Scheduled Kickoff
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="datetime-local"
                        value={toDateTimeLocalValue(match.scheduled_kickoff)}
                        onChange={(e) => handlePublish({ scheduled_kickoff: fromDateTimeLocalValue(e.target.value) })}
                        disabled={publishing}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 disabled:opacity-50"
                      />
                      {match.scheduled_kickoff && (
                        <button
                          onClick={() => handlePublish({ scheduled_kickoff: null })}
                          disabled={publishing}
                          className="text-[10px] text-red-500 hover:text-red-700 disabled:opacity-50"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-400">Shows in public Fixtures when set + visibility is Public</p>
                  </div>

                  {/* Video Public Toggle */}
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        <Video size={11} className="inline mr-1" />Public Video
                      </label>
                      <p className="text-[10px] text-slate-400">Allow video playback on the public page</p>
                    </div>
                    <button
                      onClick={() => handlePublish({ video_is_public: !match.video_is_public })}
                      disabled={publishing}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                        match.video_is_public ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
                      } disabled:opacity-50`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition ${match.video_is_public ? "translate-x-4" : "translate-x-0.5"}`} />
                    </button>
                  </div>

                  {/* AI Annotated Video Public Toggle */}
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        <Video size={11} className="inline mr-1" />Public AI Video
                      </label>
                      <p className="text-[10px] text-slate-400">Show AI-annotated video on the public page</p>
                    </div>
                    <button
                      onClick={() => handlePublish({ ai_annotated_video_is_public: !match.ai_annotated_video_is_public })}
                      disabled={publishing}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                        match.ai_annotated_video_is_public !== false ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
                      } disabled:opacity-50`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition ${match.ai_annotated_video_is_public !== false ? "translate-x-4" : "translate-x-0.5"}`} />
                    </button>
                  </div>

                  {/* AI Stats Public Toggle */}
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        <Eye size={11} className="inline mr-1" />Public AI Stats
                      </label>
                      <p className="text-[10px] text-slate-400">Show player stats, ball control &amp; foul review on the public page</p>
                    </div>
                    <button
                      onClick={() => handlePublish({ ai_stats_is_public: !match.ai_stats_is_public })}
                      disabled={publishing}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                        match.ai_stats_is_public !== false ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
                      } disabled:opacity-50`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition ${match.ai_stats_is_public !== false ? "translate-x-4" : "translate-x-0.5"}`} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Read-only visibility badge for non-admin roles */}
          {!canPublish && (
            <div className="flex items-center gap-2 border-t border-slate-100 px-1 py-2 dark:border-slate-700/60">
              <Lock size={12} className="text-slate-400" />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Visibility: <span className="font-semibold capitalize">{(match.visibility || "private").replace("_", " ")}</span>
                <span className="ml-1 text-[10px] opacity-60">(set by admin)</span>
              </span>
            </div>
          )}

          {/* Public page link */}
          {match.visibility === "public" && user?.organization_slug && (
            <a
              href={`/${user.organization_slug}/matches/${match.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 py-1 text-xs text-blue-500 hover:text-blue-400 transition"
            >
              <ExternalLink size={12} />
              View on public site
            </a>
          )}

          {/* Tab bar */}
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {getTabsForRole(user?.role_name).map(({ key, label }) => {
              const alwaysEnabled = ["overview"].includes(key);
              const foulsEnabled = key === "fouls";
              const eventsEnabled = key === "events";
              const calibrationEnabled = key === "calibration";
              const videoEnabled = key === "video" && match?.video;
              const analysisEnabled = !["overview", "video", "calibration", "fouls"].includes(key) && isCompleted;
              const disabled = !alwaysEnabled && !foulsEnabled && !eventsEnabled && !calibrationEnabled && !videoEnabled && !analysisEnabled;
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
              readOnly={readOnly}
            />
          )}
          {activeTab === "video" && (
            <VideoTab
              job={job}
              match={match}
              seekTo={videoSeekTo}
              analytics={analytics}
              foulReviewContext={foulReviewContext}
              onMatchReload={loadData}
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
              readOnly={readOnly}
            />
          )}
          {activeTab === "tactical" && (
            <TacticalTab analytics={analytics} teamNames={teamNames} />
          )}
          {activeTab === "calibration" && (
            <CalibrationTab matchId={id} onCalibrationSaved={loadData} readOnly={readOnly} />
          )}
          {activeTab === "quality" && (
            <QualityTab analytics={analytics} job={job} playerLabels={playerLabels} teamNames={teamNames} />
          )}
          {activeTab === "fouls" && (
            <FoulReviewTab matchId={id} match={match} analytics={analytics} readOnly={readOnly} onOpenInMatchVideo={(candidate) => {
              setFoulReviewContext(candidate);
              seekNonceRef.current += 1;
              setVideoSeekTo({ time: candidate.start_time_s, nonce: seekNonceRef.current });
              setActiveTab("video");
            }} />
          )}
          {activeTab === "events" && (
            <MatchEventsTab match={match} />
          )}
        </PageContainer>
      </div>

      {/* Cancel confirmation */}
      {showCancelConfirm && (
        <ConfirmDialog
          title="Cancel Fixture"
          message={`Cancel "${match.title}"? The fixture will be marked as cancelled and cannot be reversed.`}
          confirmLabel={cancelling ? "Cancelling…" : "Yes, Cancel Fixture"}
          onConfirm={handleCancelFixture}
          onCancel={() => setShowCancelConfirm(false)}
          loading={cancelling}
          variant="warning"
        />
      )}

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

      <SubscriptionGateModal {...gateModal} />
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
function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel, loading, variant = "danger" }) {
  const backdropRef = useRef(null);
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onCancel(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onCancel]);

  const isWarning = variant === "warning";

  return (
    <div
      ref={backdropRef}
      onClick={(e) => e.target === backdropRef.current && onCancel()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800">
        <div className="flex items-start gap-3 mb-4">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isWarning ? "bg-amber-100 dark:bg-amber-900/30" : "bg-red-100 dark:bg-red-900/30"}`}>
            <AlertTriangle size={20} className={isWarning ? "text-amber-600" : "text-red-600"} />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} disabled={loading} className="btn-secondary">Go Back</button>
          <button onClick={onConfirm} disabled={loading} className={isWarning ? "btn-warning" : "btn-danger"}>
            {loading && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
