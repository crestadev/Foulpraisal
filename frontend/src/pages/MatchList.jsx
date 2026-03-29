import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listMatches, deleteMatch } from "../api/matches";
import { startAnalysis } from "../api/analysis";
import { Film, Search, Upload, XCircle, Radio } from "lucide-react";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import Header from "../components/layout/Header";
import { PageContainer, Pagination } from "../components/ui";
import {
  MatchCard,
  EmptyState,
  DeleteConfirmModal,
} from "../components/dashboard";

const PAGE_SIZE = 9;

const STATUS_FILTERS = [
  { key: "all", label: "All" },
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

export default function MatchList() {
  const { user } = useAuth();
  const { hasPermission, isSystemOwner, roleName } = useAccess();
  const [searchParams, setSearchParams] = useSearchParams();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState(null);

  /* Controls state — read initial status from query string (for "Review failed" link) */
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const pollRef = useRef(null);
  const canWrite = hasPermission("matches.create");
  const isAdmin = isSystemOwner || ["org_admin", "system_owner"].includes(roleName);
  const isAnalyst = roleName === "analyst";
  const isReferee = roleName === "referee";

  /* Build source filters dynamically based on role */
  const sourceFilters = useMemo(() => {
    const base = [
      { key: "all", label: "All Sources" },
      { key: "upload", label: "Uploaded" },
      { key: "live", label: "Live Source" },
    ];
    if (isAnalyst) base.push({ key: "my_uploads", label: "My Uploads" });
    return base;
  }, [isAnalyst]);

  const fetchMatches = useCallback(() => {
    return listMatches()
      .then(({ data }) => setMatches(data.results || data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchMatches().finally(() => setLoading(false));
  }, [fetchMatches]);

  useEffect(() => {
    const hasActive = matches.some((m) => m.status === "processing" || m.status === "live");
    if (hasActive) {
      pollRef.current = setInterval(fetchMatches, 5000);
    }
    return () => clearInterval(pollRef.current);
  }, [matches, fetchMatches]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMatch(deleteTarget.id);
      setMatches((prev) => prev.filter((m) => m.id !== deleteTarget.id));
    } catch {} finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleRetry = async (matchId) => {
    setRetryingId(matchId);
    try {
      await startAnalysis(matchId);
      await fetchMatches();
    } catch {} finally {
      setRetryingId(null);
    }
  };

  /* ── Derived data ── */
  const counts = useMemo(() => ({
    total: matches.length,
    uploaded: matches.filter((m) => m.status === "uploaded").length,
    processing: matches.filter((m) => m.status === "processing").length,
    completed: matches.filter((m) => m.status === "completed").length,
    failed: matches.filter((m) => m.status === "failed").length,
    live: matches.filter((m) => m.status === "live").length,
  }), [matches]);

  const filteredMatches = useMemo(() => {
    let list = matches;
    if (sourceFilter === "my_uploads") list = list.filter((m) => m.uploaded_by === user?.id && (m.source_type || "upload") === "upload");
    else if (sourceFilter === "my_live") list = list.filter((m) => m.source_type === "live");
    else if (sourceFilter !== "all") list = list.filter((m) => (m.source_type || "upload") === sourceFilter);
    if (statusFilter !== "all") list = list.filter((m) => m.status === statusFilter);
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
  }, [matches, statusFilter, sourceFilter, searchQuery, sortBy]);

  /* Reset to page 1 when filters / search change */
  useEffect(() => { setPage(1); }, [statusFilter, sourceFilter, searchQuery, sortBy]);

  /* Pagination slice */
  const totalPages = Math.max(1, Math.ceil(filteredMatches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedMatches = filteredMatches.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const clearFilters = () => {
    setStatusFilter("all");
    setSourceFilter("all");
    setSearchQuery("");
    setSortBy("newest");
  };

  const hasActiveFilters = statusFilter !== "all" || sourceFilter !== "all" || searchQuery.trim() !== "";

  return (
    <>
      <Header title="Matches" />
      <PageContainer className="space-y-5">

        {/* ── Toolbar ── */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {matches.length} match{matches.length !== 1 && "es"} total
            {hasActiveFilters && ` · ${filteredMatches.length} shown`}
          </p>
          {canWrite && (
            <Link to="/upload" className="btn-primary shrink-0">
              <Upload size={16} /> Upload
            </Link>
          )}
        </div>

        {/* ── Controls ── */}
        <div className="space-y-3">
          {/* Row 1: Search + Sort */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or teams…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-600/60 dark:bg-slate-800 dark:text-slate-200 dark:placeholder:text-slate-500"
              />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="ml-auto rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-600/60 dark:bg-slate-800 dark:text-slate-300"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="status">By status</option>
            </select>
          </div>

          {/* Row 2: Filter chips */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Status group */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">Status</span>
              {STATUS_FILTERS.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    statusFilter === key
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-200 dark:shadow-blue-900/40"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600 dark:hover:text-slate-200"
                  }`}
                >
                  {label}
                  {key !== "all" && counts[key] > 0 && (
                    <span className={`ml-1 ${statusFilter === key ? "opacity-80" : "text-slate-400 dark:text-slate-500"}`}>{counts[key]}</span>
                  )}
                </button>
              ))}
            </div>

            {/* Divider */}
            <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-600" />

            {/* Source group */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">Source</span>
              {sourceFilters.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setSourceFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    sourceFilter === key
                      ? "bg-indigo-600 text-white shadow-sm shadow-indigo-200 dark:shadow-indigo-900/40"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600 dark:hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Grid ── */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : matches.length === 0 ? (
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
            {/* Stable 3-col grid with min row height to prevent layout shift */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {pagedMatches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  canWrite={canWrite}
                  currentUserId={user?.id}
                  isAdmin={isAdmin}
                  onDelete={setDeleteTarget}
                  onRetry={handleRetry}
                  retrying={retryingId === match.id}
                />
              ))}
            </div>

            {/* Pagination */}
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
    </>
  );
}
