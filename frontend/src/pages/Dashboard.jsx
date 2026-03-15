import { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { listMatches, deleteMatch } from "../api/matches";
import { startAnalysis } from "../api/analysis";
import { Upload } from "lucide-react";
import useAuth from "../hooks/useAuth";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import {
  StatsOverview,
  MatchCard,
  EmptyState,
  DeleteConfirmModal,
} from "../components/dashboard";

const ROLE_LABELS = {
  admin: "Administrator",
  analyst: "Analyst",
  referee: "Referee",
};

export default function Dashboard() {
  const { user } = useAuth();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const pollRef = useRef(null);

  const canWrite = user?.role === "admin" || user?.role === "analyst";

  const fetchMatches = useCallback(() => {
    return listMatches()
      .then(({ data }) => setMatches(data.results || data))
      .catch(() => {});
  }, []);

  // Initial load
  useEffect(() => {
    fetchMatches().finally(() => setLoading(false));
  }, [fetchMatches]);

  // Poll every 5s when any match is processing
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
    } catch {
      // match may already be gone
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleRetry = async (matchId) => {
    setRetryingId(matchId);
    try {
      await startAnalysis(matchId);
      await fetchMatches();
    } catch {
      // handled silently — user can retry again
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <>
      <Header title="Dashboard" />
      <PageContainer className="space-y-6">
        {/* Welcome banner */}
        <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Welcome back, {user?.username}
            </h1>
            <div className="mt-1 flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                {ROLE_LABELS[user?.role] || user?.role}
              </span>
              <span className="text-sm text-slate-500">
                Your match analysis command center
              </span>
            </div>
          </div>
          {canWrite && (
            <Link to="/upload" className="btn-primary shrink-0">
              <Upload size={16} />
              Upload New Match
            </Link>
          )}
        </section>

        {/* Stats overview */}
        {!loading && matches.length > 0 && (
          <StatsOverview matches={matches} />
        )}

        {/* Match list */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Match History</h2>
              <p className="text-sm text-slate-500">
                {matches.length} match{matches.length !== 1 && "es"} uploaded
              </p>
            </div>
            {matches.length > 0 && (
              <Link
                to="/matches"
                className="text-sm font-medium text-blue-600 hover:text-blue-700"
              >
                View all &rarr;
              </Link>
            )}
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
            </div>
          ) : matches.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <EmptyState canUpload={canWrite} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {matches.map((match) => (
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
        </section>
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
