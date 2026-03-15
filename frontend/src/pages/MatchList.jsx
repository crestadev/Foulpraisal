import { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { listMatches, deleteMatch } from "../api/matches";
import { startAnalysis } from "../api/analysis";
import { Film, Search, Upload } from "lucide-react";
import useAuth from "../hooks/useAuth";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import {
  MatchCard,
  EmptyState,
  DeleteConfirmModal,
} from "../components/dashboard";

export default function MatchList() {
  const { user } = useAuth();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [filter, setFilter] = useState("");
  const pollRef = useRef(null);

  const canWrite = user?.role === "admin" || user?.role === "analyst";

  const fetchMatches = useCallback(() => {
    return listMatches()
      .then(({ data }) => setMatches(data.results || data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchMatches().finally(() => setLoading(false));
  }, [fetchMatches]);

  useEffect(() => {
    const hasActive = matches.some((m) => m.status === "processing");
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

  const filtered = filter
    ? matches.filter((m) => m.title.toLowerCase().includes(filter.toLowerCase()))
    : matches;

  return (
    <>
      <Header title="Matches" />
      <PageContainer className="space-y-6">
        {/* Header row with search and upload action */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-slate-500">
              {matches.length} match{matches.length !== 1 && "es"} total
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search matches…"
                className="app-input pl-9 w-56"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            {canWrite && (
              <Link to="/upload" className="btn-primary shrink-0">
                <Upload size={16} />
                Upload
              </Link>
            )}
          </div>
        </div>

        {/* Match grid */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : filtered.length === 0 && matches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <EmptyState canUpload={canWrite} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Film size={32} className="mx-auto text-slate-300 mb-3" />
            <p className="text-sm text-slate-500">No matches found for "{filter}"</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((match) => (
              <MatchCard
                key={match.id}
                match={match}
                canWrite={canWrite}
                onDelete={setDeleteTarget}
                onRetry={handleRetry}
                retrying={retryingId === match.id}
              />
            ))}
          </div>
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
