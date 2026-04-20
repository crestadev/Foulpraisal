/**
 * PublicationRequests — dedicated page for reviewing publication requests.
 * Accessible at /app/publish/requests
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Loader2, ArrowLeft, ExternalLink,
  Calendar, Bell, Check, X, ArrowRight, User, MapPin, Trophy,
  Shield, Globe, Eye,
} from "lucide-react";
import { listPublicationRequests, reviewPublicationRequest } from "../api/matches";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import { VisBadge, WorkflowStatusBadge as StatusBadge } from "../components/shared/WorkflowBadges";
import { formatDate, formatDateTime } from "../utils/format";

const fmtDate = formatDate;
const fmtDateTime = formatDateTime;

const VIS = {
  public: { label: "Public" },
  unlisted: { label: "Unlisted" },
  private: { label: "Private" },
};

/* ================================================================== */
export default function PublicationRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("pending");
  const [reviewingReq, setReviewingReq] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const { data } = await listPublicationRequests();
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Publication requests fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); fetchData(); }, [fetchData]);

  const pending = useMemo(() => requests.filter((r) => r.status === "pending"), [requests]);
  const history = useMemo(() => requests.filter((r) => r.status !== "pending"), [requests]);
  const shown = tab === "pending" ? pending : tab === "history" ? history : requests;

  const handleReview = async (reqId, action) => {
    setReviewingReq(reqId);
    try {
      await reviewPublicationRequest(reqId, action);
      await fetchData();
    } catch (err) {
      console.error("Review error:", err?.response?.data || err.message);
    } finally {
      setReviewingReq(null);
    }
  };

  return (
    <>
      <Header title="Publication Requests" />
      <PageContainer className="space-y-5">

        {/* Back link */}
        <Link
          to="/app/publish"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition"
        >
          <ArrowLeft size={14} /> Back to Publishing
        </Link>

        {/* Tab toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-amber-500" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Publication Requests
            </h2>
            {pending.length > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                {pending.length}
              </span>
            )}
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
            {[
              { k: "all", l: "All", n: requests.length },
              { k: "pending", l: "Pending", n: pending.length },
              { k: "history", l: "History", n: history.length },
            ].map(({ k, l, n }) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  tab === k
                    ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
                }`}
              >
                {l} <span className="ml-1 text-[10px] opacity-60">{n}</span>
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <Bell size={32} className="text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tab === "pending" ? "No pending requests." : tab === "history" ? "No review history yet." : "No publication requests."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {shown.map((req) => (
              <RequestCard
                key={req.id}
                req={req}
                isPending={tab !== "history" && req.status === "pending"}
                reviewingReq={reviewingReq}
                onReview={handleReview}
              />
            ))}
          </div>
        )}
      </PageContainer>
    </>
  );
}

/* ════════════════════════════════════════════════════════════════════
   REQUEST CARD
   ════════════════════════════════════════════════════════════════════ */
function RequestCard({ req, isPending, reviewingReq, onReview }) {
  const teams = req.match_teams || [];
  const home = teams[0]?.name || "Team 1";
  const away = teams[1]?.name || "Team 2";
  const score = req.match_score;
  const reqVis = req.requested_visibility || "public";
  const curVis = req.match_visibility || "private";

  return (
    <div className={`rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-800 ${
      isPending ? "border-amber-200 dark:border-amber-700/40" : "border-slate-200 dark:border-slate-700"
    }`}>
      {/* Match info */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Shield size={14} className="shrink-0 text-slate-400" />
            <Link
              to={`/app/matches/${req.match}`}
              className="text-sm font-bold text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400 truncate"
            >
              {home} vs {away}
            </Link>
            {score && (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                {score.home} – {score.away}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            {req.match_title && <span className="font-medium">{req.match_title}</span>}
            {req.match_competition && <span className="flex items-center gap-1"><Trophy size={10} /> {req.match_competition}</span>}
            {req.match_venue && <span className="flex items-center gap-1"><MapPin size={10} /> {req.match_venue}</span>}
            {req.match_scheduled_kickoff && <span className="flex items-center gap-1"><Calendar size={10} /> {fmtDateTime(req.match_scheduled_kickoff)}</span>}
            <StatusBadge status={req.match_status} />
          </div>
        </div>

        {/* Visibility transition */}
        <div className="shrink-0 flex items-center gap-1.5">
          <VisBadge vis={curVis} />
          <ArrowRight size={12} className="text-slate-400" />
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
            reqVis === "public"
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
              : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
          }`}>
            {reqVis === "public" ? <Globe size={10} /> : <Eye size={10} />}
            {VIS[reqVis]?.label || reqVis}
          </span>
        </div>
      </div>

      {/* Requester + actions */}
      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <User size={12} />
          <span className="font-medium text-slate-700 dark:text-slate-300">{req.requested_by_name}</span>
          {req.requested_by_role && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-400">
              {req.requested_by_role}
            </span>
          )}
          <span>&middot;</span>
          <span>{fmtDate(req.created_at)}</span>
        </div>

        {isPending ? (
          <div className="flex items-center gap-2">
            <Link
              to={`/app/matches/${req.match}`}
              className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-blue-600 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-blue-400"
            >
              <ExternalLink size={12} /> View
            </Link>
            <button
              onClick={() => onReview(req.id, "approve")}
              disabled={reviewingReq === req.id}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition disabled:opacity-50"
            >
              {reviewingReq === req.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
              Approve
            </button>
            <button
              onClick={() => onReview(req.id, "reject")}
              disabled={reviewingReq === req.id}
              className="flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition disabled:opacity-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-900/20"
            >
              <X size={12} /> Reject
            </button>
          </div>
        ) : (
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
            req.status === "approved"
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
              : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
          }`}>
            {req.status}
          </span>
        )}
      </div>

      {/* Reason */}
      {req.reason && (
        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs italic text-slate-500 dark:bg-slate-700/50 dark:text-slate-400">
          &ldquo;{req.reason}&rdquo;
        </p>
      )}
    </div>
  );
}
