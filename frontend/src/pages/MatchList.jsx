import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { listMatches, deleteMatch } from "../api/matches";
import { startAnalysis } from "../api/analysis";
import { Film, Search, Upload, XCircle, Radio, Plus, User, ArrowLeft, SlidersHorizontal, ChevronDown } from "lucide-react";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import Header from "../components/layout/Header";
import { PageContainer, Pagination } from "../components/ui";
import CreateMatchModal from "../components/matches/CreateMatchModal";
import {
  MatchCard,
  EmptyState,
  DeleteConfirmModal,
} from "../components/dashboard";

const PAGE_SIZE = 9;

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "scheduled", label: "Scheduled" },
  { key: "uploaded", label: "Saved" },
  { key: "processing", label: "Processing" },
  { key: "completed", label: "Completed" },
  { key: "failed", label: "Failed" },
  { key: "live", label: "Running" },
];

const SOURCE_FILTERS = [
  { key: "all", label: "All Sources" },
  { key: "upload", label: "Uploaded" },
  { key: "live", label: "Live Source" },
];

const VISIBILITY_FILTERS = [
  { key: "all", label: "All" },
  { key: "private", label: "Private" },
  { key: "org_only", label: "Org Only" },
  { key: "public", label: "Public" },
];

const SCOPE_TABS = [
  { key: "mine", label: "My Matches" },
  { key: "org",  label: "Org Matches" },
];

/* ── User Profile Card — shown in the Org Matches grid ── */
function OrgUserCard({ userId, name, profilePicture, role, matchCount, onClick }) {
  return (
    <button
      onClick={onClick}
      className="group relative flex flex-col items-center rounded-2xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-800/80 pt-10 pb-5 px-4 shadow-sm transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-blue-500/60 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400/60"
    >
      {/* Decorative top strip */}
      <div className="absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 opacity-0 group-hover:opacity-100 transition-opacity" />

      {profilePicture ? (
        <img
          src={profilePicture}
          alt={name}
          className="h-[72px] w-[72px] rounded-full object-cover ring-[3px] ring-white dark:ring-slate-700 shadow-md group-hover:ring-blue-100 dark:group-hover:ring-blue-900/40 transition-all duration-200"
        />
      ) : (
        <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-700 dark:to-slate-600 ring-[3px] ring-white dark:ring-slate-700 shadow-md group-hover:ring-blue-100 dark:group-hover:ring-blue-900/40 transition-all duration-200">
          <User size={28} className="text-slate-400 dark:text-slate-500" />
        </div>
      )}

      <div className="text-center mt-3 space-y-1">
        <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight">
          {name}
        </p>
        {role && (
          <span className="inline-block rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {role}
          </span>
        )}
        <p className="text-xs font-medium text-blue-500 dark:text-blue-400 pt-0.5">
          {matchCount} match{matchCount !== 1 ? "es" : ""}
        </p>
      </div>
    </button>
  );
}

export default function MatchList() {
  const { user } = useAuth();
  const { hasPermission, isSystemOwner, roleName } = useAccess();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  /* Data */
  const [myMatches, setMyMatches] = useState([]);
  const [orgMatches, setOrgMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  /* Active tab */
  const [activeTab, setActiveTab] = useState("mine");

  /* Org Matches: selected user drill-down */
  const [selectedOrgUser, setSelectedOrgUser] = useState(null);

  /* Controls */
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [visibilityFilter, setVisibilityFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const pollRef = useRef(null);
  const canWrite = hasPermission("matches.create");
  const canDeleteMatch = hasPermission("matches.delete");
  const isAdmin = isSystemOwner || ["org_admin", "system_owner"].includes(roleName);
  const isAnalyst = roleName === "analyst";

  /* ── Fetch logic ── */
  const fetchData = useCallback(async () => {
    try {
      if (isAdmin) {
        // Admin: single fetch of "all", then split client-side
        const { data } = await listMatches("all");
        const all = data.results || data;
        setMyMatches(all.filter((m) => m.uploaded_by === user?.id));
        setOrgMatches(all.filter((m) => m.uploaded_by !== user?.id));
      } else if (isAnalyst) {
        // Analyst: fetch both scopes
        const [mineRes, orgRes] = await Promise.all([
          listMatches("mine"),
          listMatches("org"),
        ]);
        setMyMatches(mineRes.data.results || mineRes.data);
        setOrgMatches(orgRes.data.results || orgRes.data);
      } else {
        // Referee / fallback: own only
        const { data } = await listMatches("mine");
        setMyMatches(data.results || data);
        setOrgMatches([]);
      }
    } catch {}
  }, [isAdmin, isAnalyst, user?.id]);

  useEffect(() => {
    setLoading(true);
    fetchData().finally(() => setLoading(false));
  }, [fetchData]);

  /* Poll for active matches */
  useEffect(() => {
    const allMatches = [...myMatches, ...orgMatches];
    const hasActive = allMatches.some((m) => m.status === "processing" || m.status === "live");
    if (hasActive) {
      pollRef.current = setInterval(fetchData, 5000);
    }
    return () => clearInterval(pollRef.current);
  }, [myMatches, orgMatches, fetchData]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMatch(deleteTarget.id);
      setMyMatches((prev) => prev.filter((m) => m.id !== deleteTarget.id));
      setOrgMatches((prev) => prev.filter((m) => m.id !== deleteTarget.id));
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

  /* ── The match list that the current view is operating on ── */
  const activeMatches = activeTab === "mine" ? myMatches : orgMatches;

  /* If in org tab with a selected user, filter to that user's matches */
  const baseMatches = useMemo(() => {
    if (activeTab === "org" && selectedOrgUser) {
      return orgMatches.filter((m) => m.uploaded_by === selectedOrgUser.id);
    }
    return activeMatches;
  }, [activeTab, activeMatches, orgMatches, selectedOrgUser]);

  /* ── Derived data ── */
  const counts = useMemo(() => ({
    total: baseMatches.length,
    draft: baseMatches.filter((m) => m.status === "draft").length,
    scheduled: baseMatches.filter((m) => m.status === "scheduled").length,
    uploaded: baseMatches.filter((m) => m.status === "uploaded").length,
    processing: baseMatches.filter((m) => m.status === "processing").length,
    completed: baseMatches.filter((m) => m.status === "completed").length,
    failed: baseMatches.filter((m) => m.status === "failed").length,
    live: baseMatches.filter((m) => m.status === "live").length,
  }), [baseMatches]);

  /* Group org matches by user — for the user card grid */
  const orgUsers = useMemo(() => {
    const map = new Map();
    orgMatches.forEach((m) => {
      if (!m.uploaded_by) return;
      if (!map.has(m.uploaded_by)) {
        map.set(m.uploaded_by, {
          id: m.uploaded_by,
          name: m.uploaded_by_first_name || m.uploaded_by_username || `User ${m.uploaded_by}`,
          profilePicture: m.uploaded_by_profile_picture || null,
          role: m.uploaded_by_role || null,
          matchCount: 0,
        });
      }
      map.get(m.uploaded_by).matchCount++;
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [orgMatches]);

  const filteredMatches = useMemo(() => {
    let list = baseMatches;
    if (sourceFilter !== "all") list = list.filter((m) => (m.source_type || "upload") === sourceFilter);
    if (statusFilter !== "all") list = list.filter((m) => m.status === statusFilter);
    if (visibilityFilter !== "all") list = list.filter((m) => (m.visibility || "org_only") === visibilityFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((m) =>
        [m.title, m.team_1_name, m.team_2_name].some((f) => (f || "").toLowerCase().includes(q))
      );
    }
    if (sortBy === "oldest") list = [...list].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    else if (sortBy === "status") list = [...list].sort((a, b) => (a.status || "").localeCompare(b.status || ""));
    else list = [...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return list;
  }, [baseMatches, statusFilter, sourceFilter, visibilityFilter, searchQuery, sortBy]);

  /* Reset page when filters change */
  useEffect(() => { setPage(1); }, [statusFilter, sourceFilter, visibilityFilter, searchQuery, sortBy, activeTab, selectedOrgUser]);

  /* Clear selected user when switching tabs */
  useEffect(() => { setSelectedOrgUser(null); }, [activeTab]);

  /* Pagination */
  const totalPages = Math.max(1, Math.ceil(filteredMatches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedMatches = filteredMatches.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const clearFilters = () => {
    setStatusFilter("all");
    setSourceFilter("all");
    setVisibilityFilter("all");
    setSearchQuery("");
    setSortBy("newest");
  };

  const hasActiveFilters = statusFilter !== "all" || sourceFilter !== "all" || visibilityFilter !== "all" || searchQuery.trim() !== "";

  /* Are we in the "org tab, showing user cards" state (no user selected yet)? */
  const showingOrgUserGrid = activeTab === "org" && !selectedOrgUser;

  return (
    <>
      <Header title="Matches" />
      <PageContainer className="space-y-5">

        {/* ── Toolbar ── */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {myMatches.length + orgMatches.length} match{myMatches.length + orgMatches.length !== 1 ? "es" : ""} total
          </p>
          {canWrite && (
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="btn-secondary shrink-0"
                >
                  <Plus size={16} /> Create Match
                </button>
              )}
              <Link to="/app/upload" className="btn-primary shrink-0">
                <Upload size={16} /> Upload
              </Link>
            </div>
          )}
        </div>

        {/* ── Scope tabs — both analyst and admin ── */}
        {(isAnalyst || isAdmin) && (
          <div className="flex gap-1 rounded-xl bg-slate-100 dark:bg-slate-700/50 p-1 w-fit">
            {SCOPE_TABS.map(({ key, label }) => {
              const count = key === "mine" ? myMatches.length : orgMatches.length;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`rounded-lg px-4 py-1.5 text-sm font-medium transition ${
                    activeTab === key
                      ? "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  }`}
                >
                  {label}
                  {count > 0 && (
                    <span className={`ml-1.5 text-[11px] ${activeTab === key ? "text-slate-500 dark:text-slate-400" : "text-slate-400 dark:text-slate-500"}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* ── Org tab: Back button when viewing a user's matches ── */}
        {activeTab === "org" && selectedOrgUser && (
          <button
            onClick={() => setSelectedOrgUser(null)}
            className="flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium transition"
          >
            <ArrowLeft size={16} />
            <span>Back to all users</span>
            <span className="text-slate-400 dark:text-slate-500 font-normal">&middot; Viewing {selectedOrgUser.name}&rsquo;s matches</span>
          </button>
        )}

        {/* ── Controls — hidden when showing org user grid (no user selected) ── */}
        {!showingOrgUserGrid && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/50 bg-white/80 dark:bg-slate-800/60 backdrop-blur-sm shadow-sm">
            {/* Row 1: Search + Sort */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-700/40">
              <div className="relative flex-1 max-w-sm">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title or teams…"
                  className="w-full rounded-lg border-0 bg-slate-50 dark:bg-slate-700/50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:text-slate-200 dark:placeholder:text-slate-500"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="ml-auto rounded-lg border-0 bg-slate-50 dark:bg-slate-700/50 px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:text-slate-300"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="status">By status</option>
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

            {/* Row 2: Filter groups */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-4 py-3">
              {/* Status */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">Status</span>
                <div className="flex items-center gap-1 rounded-lg bg-slate-50 dark:bg-slate-700/40 p-0.5">
                  {STATUS_FILTERS.map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setStatusFilter(key)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all ${
                        statusFilter === key
                          ? "bg-white dark:bg-slate-600 text-blue-600 dark:text-blue-400 shadow-sm"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      }`}
                    >
                      {label}
                      {key !== "all" && counts[key] > 0 && (
                        <span className={`ml-0.5 text-[10px] ${
                          statusFilter === key ? "text-blue-400 dark:text-blue-300" : "text-slate-400 dark:text-slate-500"
                        }`}>{counts[key]}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Source */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">Source</span>
                <div className="flex items-center gap-1 rounded-lg bg-slate-50 dark:bg-slate-700/40 p-0.5">
                  {SOURCE_FILTERS.map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setSourceFilter(key)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all ${
                        sourceFilter === key
                          ? "bg-white dark:bg-slate-600 text-indigo-600 dark:text-indigo-400 shadow-sm"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visibility — admin always, analyst only when viewing a user's matches */}
              {(isAdmin || (isAnalyst && selectedOrgUser)) && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">Visibility</span>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-50 dark:bg-slate-700/40 p-0.5">
                    {VISIBILITY_FILTERS.map(({ key, label }) => (
                      <button
                        key={key}
                        onClick={() => setVisibilityFilter(key)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all ${
                          visibilityFilter === key
                            ? "bg-white dark:bg-slate-600 text-emerald-600 dark:text-emerald-400 shadow-sm"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Content ── */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : showingOrgUserGrid ? (
          /* ── Org tab: User card grid ── */
          orgUsers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-600/60 dark:bg-slate-800 max-w-md mx-auto">
              <div className="flex flex-col items-center gap-3 py-14 px-6 text-center">
                <User size={32} className="text-slate-300 dark:text-slate-600" />
                <p className="text-sm text-slate-500 dark:text-slate-400">No other users have shared matches yet.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <div className="h-px flex-1 bg-gradient-to-r from-slate-200 dark:from-slate-700 to-transparent" />
                <p className="text-xs font-medium text-slate-400 dark:text-slate-500 shrink-0">{orgUsers.length} team member{orgUsers.length !== 1 ? "s" : ""}</p>
                <div className="h-px flex-1 bg-gradient-to-l from-slate-200 dark:from-slate-700 to-transparent" />
              </div>
              <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {orgUsers.map((u) => (
                  <OrgUserCard
                  key={u.id}
                  userId={u.id}
                  name={u.name}
                  profilePicture={u.profilePicture}
                  role={u.role}
                  matchCount={u.matchCount}
                  onClick={() => setSelectedOrgUser(u)}
                />
              ))}
              </div>
            </div>
          )
        ) : baseMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-600/60 dark:bg-slate-800 max-w-2xl mx-auto">
            <EmptyState canUpload={canWrite} />
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-600/60 dark:bg-slate-800 max-w-md mx-auto">
            <div className="flex flex-col items-center gap-3 py-14 px-6 text-center">
              <XCircle size={32} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500 dark:text-slate-400">No matches match your current filters.</p>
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
      </PageContainer>

      {deleteTarget && (
        <DeleteConfirmModal
          matchTitle={deleteTarget.title}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          loading={deleting}
        />
      )}

      <CreateMatchModal
        open={showCreateModal}
        onCreated={(match) => {
          setShowCreateModal(false);
          navigate(`/app/matches/${match.id}`);
        }}
        onCancel={() => setShowCreateModal(false)}
      />
    </>
  );
}
