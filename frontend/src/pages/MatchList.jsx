import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listMatches, deleteMatch } from "../api/matches";
import { startAnalysis } from "../api/analysis";
import {
  Search, Plus, XCircle, ChevronRight, AlertTriangle,
  Clock, Radio, FileText, Eye, Archive, User, ArrowLeft,
} from "lucide-react";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import Header from "../components/layout/Header";
import { PageContainer, Pagination } from "../components/ui";
import {
  MatchCard,
  EmptyState,
  DeleteConfirmModal,
} from "../components/dashboard";
import CreateMatchWizard from "../components/wizards/CreateMatchWizard";

const PAGE_SIZE = 12;

/**
 * Workflow queues — the core operational view.
 * Each queue maps a set of statuses to an operational concern.
 */
const WORKFLOW_QUEUES = [
  { key: "draft",     label: "Drafts",           statuses: ["draft"],                   icon: FileText,      color: "amber"   },
  { key: "scheduled", label: "Scheduled",         statuses: ["scheduled"],               icon: Clock,         color: "blue"    },
  { key: "live",      label: "Live",              statuses: ["live"],                    icon: Radio,         color: "red"     },
  { key: "processing",label: "Processing",        statuses: ["processing", "uploaded"],  icon: FileText,      color: "indigo"  },
  { key: "review",    label: "Review Ready",      statuses: ["completed"],               icon: Eye,           color: "emerald" },
  { key: "failed",    label: "Failed",            statuses: ["failed"],                  icon: AlertTriangle, color: "red"     },
  { key: "finalized", label: "Finalized",         statuses: ["finalized", "published"],  icon: Archive,       color: "slate"   },
  { key: "cancelled", label: "Cancelled",         statuses: [],  wfState: "cancelled",   icon: XCircle,       color: "rose"    },
];

/* Analyst sees a simpler set of queues focused on analysis work */
const ANALYST_QUEUES = [
  { key: "draft",     label: "Drafts",          statuses: ["draft"],                   icon: FileText,      color: "amber"   },
  { key: "scheduled", label: "Scheduled",       statuses: ["scheduled"],               icon: Clock,         color: "blue"    },
  { key: "processing",label: "Processing",      statuses: ["processing", "uploaded"],  icon: FileText,      color: "indigo"  },
  { key: "review",    label: "Review Ready",    statuses: ["completed"],               icon: Eye,           color: "emerald" },
  { key: "failed",    label: "Failed",          statuses: ["failed"],                  icon: AlertTriangle, color: "red"     },
  { key: "finalized", label: "Finalized",       statuses: ["finalized", "published"],  icon: Archive,       color: "slate"   },
];

/* Referee sees only fixture-relevant queues */
const MO_QUEUES = [
  { key: "draft",     label: "Drafts",          statuses: ["draft"],                   icon: FileText,      color: "amber"   },
  { key: "scheduled", label: "Scheduled",       statuses: ["scheduled"],               icon: Clock,         color: "blue"    },
  { key: "live",      label: "Live",            statuses: ["live"],                    icon: Radio,         color: "red"     },
];

/* Team manager sees team schedule + results only (no drafts, processing, failed) */
const TM_QUEUES = [
  { key: "scheduled", label: "Scheduled",       statuses: ["scheduled"],               icon: Clock,         color: "blue"    },
  { key: "live",      label: "Live",            statuses: ["live"],                    icon: Radio,         color: "red"     },
  { key: "review",    label: "Completed",       statuses: ["completed"],               icon: Eye,           color: "emerald" },
  { key: "finalized", label: "Finalized",       statuses: ["finalized", "published"],  icon: Archive,       color: "slate"   },
];

const SORT_OPTIONS = [
  { key: "newest",  label: "Newest first" },
  { key: "oldest",  label: "Oldest first" },
  { key: "kickoff", label: "By kickoff" },
];

export default function MatchList({ scope: scopeProp } = {}) {
  const { user } = useAuth();
  const { hasPermission, isSystemOwner, roleName } = useAccess();
  const [searchParams] = useSearchParams();
  const assignedOnly = scopeProp === "assigned";

  /* Analyst & OrgAdmin on /app/matches get My/Org tabs */
  const showMyOrgTabs = !assignedOnly && ["analyst", "org_admin"].includes(roleName);
  const [viewTab, setViewTab] = useState("my"); // "my" | "org"

  const [matches, setMatches] = useState([]);
  const [orgMatches, setOrgMatches] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [showWizard, setShowWizard] = useState(false);

  /* Active queue filter — null means "all" */
  const [activeQueue, setActiveQueue] = useState(searchParams.get("status") || null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const pollRef = useRef(null);
  const canWrite = hasPermission("matches.create");
  const canDeleteMatch = hasPermission("matches.delete");
  const isAdmin = isSystemOwner || ["org_admin", "system_owner"].includes(roleName);
  const isAnalyst = roleName === "analyst";
  const isMO = roleName === "referee";
  const isTM = roleName === "team_manager";
  const queues = isAnalyst ? ANALYST_QUEUES : isMO ? MO_QUEUES : isTM ? TM_QUEUES : WORKFLOW_QUEUES;

  /* ── Fetch — single call + org scope for My/Org tab roles ── */
  const fetchData = useCallback(async () => {
    try {
      const myScope = showMyOrgTabs ? "mine" : (assignedOnly ? "assigned" : "all");
      const { data } = await listMatches(myScope);
      setMatches(data.results || data);
      if (showMyOrgTabs) {
        const { data: orgData } = await listMatches("org");
        setOrgMatches(orgData.results || orgData);
      }
    } catch {}
  }, [showMyOrgTabs]);

  useEffect(() => {
    setLoading(true);
    fetchData().finally(() => setLoading(false));
  }, [fetchData]);

  /* Poll for active matches */
  useEffect(() => {
    const hasActive = matches.some((m) => m.status === "processing" || m.status === "live");
    if (hasActive) {
      pollRef.current = setInterval(fetchData, 5000);
    }
    return () => clearInterval(pollRef.current);
  }, [matches, fetchData]);

  /* ── Queue counts (based on active view) ── */
  const baseMatchList = showMyOrgTabs && viewTab === "org" ? orgMatches : matches;

  // Derive unique uploaders from org matches for browse strip
  const orgUsers = useMemo(() => {
    if (viewTab !== "org" || !orgMatches.length) return [];
    const map = new Map();
    orgMatches.forEach((m) => {
      if (!m.uploaded_by || m.uploaded_by === user?.id) return; // skip current user
      // Skip competition managers — they manage scheduling, not analysis/live
      if ((m.uploaded_by_role || "").toLowerCase().includes("competition")) return;
      if (!map.has(m.uploaded_by)) {
        map.set(m.uploaded_by, {
          id: m.uploaded_by,
          username: m.uploaded_by_username || "Unknown",
          name: m.uploaded_by_first_name || m.uploaded_by_username || "Unknown",
          picture: m.uploaded_by_profile_picture || null,
          role: m.uploaded_by_role || "",
          count: 0,
        });
      }
      map.get(m.uploaded_by).count += 1;
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [orgMatches, viewTab, user?.id]);

  // Apply user filter for org tab
  const activeMatchList = useMemo(() => {
    if (!selectedUserId || viewTab !== "org") return baseMatchList;
    return baseMatchList.filter((m) => m.uploaded_by === selectedUserId);
  }, [baseMatchList, selectedUserId, viewTab]);

  const queueCounts = useMemo(() => {
    let base = activeMatchList;
    if (assignedOnly) {
      // Assigned view: hide finished states (analyst sees completed on /app/matches)
      const DONE = ["completed", "finalized", "published", "cancelled"];
      base = base.filter((m) => !DONE.includes(m.status));
    }
    const counts = {};
    queues.forEach((q) => {
      if (q.wfState) {
        counts[q.key] = base.filter((m) => m.workflow_state === q.wfState).length;
      } else {
        counts[q.key] = base.filter((m) => q.statuses.includes(m.status) && m.workflow_state !== "cancelled").length;
      }
    });
    return counts;
  }, [activeMatchList, assignedOnly, queues]);

  /* ── Filtering ── */
  const filteredMatches = useMemo(() => {
    let list = activeMatchList;

    // Assigned view: hide finished states (analyst sees completed on /app/matches)
    if (assignedOnly) {
      const DONE = ["completed", "finalized", "published", "cancelled"];
      list = list.filter((m) => !DONE.includes(m.status));
    }

    // Queue filter
    if (activeQueue) {
      const queue = queues.find((q) => q.key === activeQueue);
      if (queue) {
        if (queue.wfState) {
          list = list.filter((m) => m.workflow_state === queue.wfState);
        } else {
          list = list.filter((m) => queue.statuses.includes(m.status) && m.workflow_state !== "cancelled");
        }
      }
    } else {
      // "All" tab — exclude cancelled
      list = list.filter((m) => m.workflow_state !== "cancelled");
    }

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((m) =>
        [m.title, m.team_1_name, m.team_2_name, m.competition, m.home_team_name, m.away_team_name]
          .some((f) => (f || "").toLowerCase().includes(q))
      );
    }

    // Sort
    if (sortBy === "oldest") list = [...list].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    else if (sortBy === "kickoff") list = [...list].sort((a, b) => new Date(a.scheduled_kickoff || 0) - new Date(b.scheduled_kickoff || 0));
    else list = [...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return list;
  }, [activeMatchList, assignedOnly, activeQueue, searchQuery, sortBy]);

  useEffect(() => { setPage(1); }, [activeQueue, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredMatches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedMatches = filteredMatches.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMatch(deleteTarget.id);
      await fetchData();
    } catch {} finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleRetry = async (matchId) => {
    setRetryingId(matchId);
    try {
      await startAnalysis(matchId);
      await fetchData();
    } catch {} finally {
      setRetryingId(null);
    }
  };

  const clearFilters = () => {
    setActiveQueue(null);
    setSearchQuery("");
    setSortBy("newest");
    setSelectedUserId(null);
  };

  const hasActiveFilters = activeQueue || searchQuery.trim() || selectedUserId;

  /* Page title varies by role function */
  const pageTitle = assignedOnly ? "My Assigned Fixtures" : roleName === "org_admin" ? "All Matches" : isTM ? "Team Schedule" : showMyOrgTabs ? "Matches" : "Fixtures";

  /* For analyst: can create draft matches */
  const canCreateDraft = roleName === "analyst";

  return (
    <>
      <Header title={pageTitle} />

      {/* ── Inline Create Match Wizard ── */}
      {showWizard && (
        <PageContainer className="py-8">
          <CreateMatchWizard onClose={() => { setShowWizard(false); fetchData(); }} />
        </PageContainer>
      )}

      {!showWizard && (
      <PageContainer className="space-y-5">

        {/* ── My / Org tab switcher for analyst & org_admin ── */}
        {showMyOrgTabs && (
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50 self-start">
            <button
              onClick={() => { setViewTab("my"); setActiveQueue(null); setPage(1); setSelectedUserId(null); }}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                viewTab === "my"
                  ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              My Matches
            </button>
            <button
              onClick={() => { setViewTab("org"); setActiveQueue(null); setPage(1); setSelectedUserId(null); }}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                viewTab === "org"
                  ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              Org Matches
            </button>
          </div>
        )}

        {/* ══════ ORG MATCHES: User browse view ══════ */}
        {showMyOrgTabs && viewTab === "org" && !selectedUserId && (
          <>
            {loading ? (
              <div className="flex justify-center py-20">
                <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
              </div>
            ) : orgUsers.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-20 text-center">
                <User size={36} className="text-slate-300 dark:text-slate-600" />
                <p className="text-sm text-slate-500 dark:text-slate-400">No other members have shared matches yet.</p>
              </div>
            ) : (
              <div>
                <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
                  {orgUsers.length} member{orgUsers.length !== 1 && "s"} with shared matches
                </p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {orgUsers.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => { setSelectedUserId(u.id); setPage(1); setActiveQueue(null); }}
                      className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-600 text-left"
                    >
                      {u.picture ? (
                        <img src={u.picture} alt={u.name} className="h-12 w-12 rounded-full object-cover shrink-0" />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-700 shrink-0">
                          <User size={22} className="text-slate-400 dark:text-slate-500" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{u.name}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 capitalize">{(u.role || "").replace(/_/g, " ")}</p>
                      </div>
                      <div className="flex flex-col items-end shrink-0">
                        <span className="text-lg font-bold text-slate-700 dark:text-slate-200">{u.count}</span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">match{u.count !== 1 && "es"}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* ══════ ORG MATCHES: Selected user — back + header ══════ */}
        {showMyOrgTabs && viewTab === "org" && selectedUserId && (() => {
          const su = orgUsers.find((u) => u.id === selectedUserId);
          return su ? (
            <div className="flex items-center gap-4">
              <button
                onClick={() => { setSelectedUserId(null); setActiveQueue(null); setSearchQuery(""); setPage(1); }}
                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-slate-700 transition"
              >
                <ArrowLeft size={14} /> All Members
              </button>
              <div className="flex items-center gap-3">
                {su.picture ? (
                  <img src={su.picture} alt={su.name} className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-700">
                    <User size={15} className="text-slate-400 dark:text-slate-500" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{su.name}</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 capitalize">{(su.role || "").replace(/_/g, " ")}</p>
                </div>
              </div>
            </div>
          ) : null;
        })()}

        {/* ══════ MATCH LIST (My Matches tab, Assigned view, or Org with user selected) ══════ */}
        {(viewTab !== "org" || selectedUserId || !showMyOrgTabs) && (<>

        {/* ── Top bar: count + actions ── */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {filteredMatches.length} {assignedOnly ? "fixture" : "match"}{filteredMatches.length !== 1 ? "es" : ""}
              {activeQueue && (
                <span className="ml-1">
                  &middot; showing <span className="font-medium text-slate-700 dark:text-slate-200">
                    {queues.find((q) => q.key === activeQueue)?.label}
                  </span>
                </span>
              )}
            </p>
            {assignedOnly && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                Showing pending fixtures assigned to you
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canWrite && (
              <Link to="/app/fixtures/create" className="btn-primary shrink-0">
                <Plus size={16} /> New Fixture
              </Link>
            )}
            {isAdmin && (
              <button onClick={() => setShowWizard(true)} className="btn-primary shrink-0">
                <Plus size={16} /> New Match
              </button>
            )}
            {canCreateDraft && (
              <Link to="/app/matches/draft/create" className="btn-primary shrink-0">
                <Plus size={16} /> New Draft
              </Link>
            )}
          </div>
        </div>

        {/* ── Workflow Queue Tabs ── */}
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
          <button
            onClick={() => setActiveQueue(null)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              !activeQueue
                ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            All
            <span className="ml-0.5 text-[10px] opacity-60">{Object.values(queueCounts).reduce((a, b) => a + b, 0)}</span>
          </button>
          {queues.map((q) => {
            const Icon = q.icon;
            const count = queueCounts[q.key];
            const isActive = activeQueue === q.key;
            return (
              <button
                key={q.key}
                onClick={() => setActiveQueue(isActive ? null : q.key)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon size={13} />
                {q.label}
                <span className="ml-0.5 text-[10px] opacity-60">{count}</span>
              </button>
            );
          })}
        </div>

        {/* ── Search & Sort ── */}
        <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur-sm dark:border-slate-700/50 dark:bg-slate-800/60">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search fixtures…"
              className="w-full rounded-lg border-0 bg-slate-50 dark:bg-slate-700/50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:text-slate-200 dark:placeholder:text-slate-500"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="ml-auto rounded-lg border-0 bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:text-slate-300"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>{opt.label}</option>
            ))}
          </select>
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
            >
              <XCircle size={13} /> Clear
            </button>
          )}
        </div>

        {/* ── Content ── */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : activeMatchList.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-600/60 dark:bg-slate-800 max-w-2xl mx-auto">
            <EmptyState canUpload={canWrite} roleName={roleName} />
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-600/60 dark:bg-slate-800 max-w-md mx-auto">
            <div className="flex flex-col items-center gap-3 py-14 px-6 text-center">
              <XCircle size={32} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500 dark:text-slate-400">No fixtures match your current filters.</p>
              <button onClick={clearFilters} className="btn-secondary px-4 py-1.5 text-xs">
                Clear filters
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {pagedMatches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  canWrite={canWrite}
                  canDeleteMatch={canDeleteMatch}
                  currentUserId={user?.id}
                  isAdmin={isAdmin}
                  compact={isAnalyst || isMO || isTM}
                  showCreator={false}
                  onDelete={setDeleteTarget}
                  onRetry={handleRetry}
                  retrying={retryingId === match.id}
                />
              ))}
            </div>

            <Pagination
              page={safePage}
              totalPages={totalPages}
              count={filteredMatches.length}
              onPageChange={setPage}
              className="pt-2"
            />
          </>
        )}
        </>)}      </PageContainer>
      )}

      {deleteTarget && (
        <DeleteConfirmModal
          matchTitle={deleteTarget.title}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          loading={deleting}
        />
      )}
    </>
  );
}
