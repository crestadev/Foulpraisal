import { useState, useEffect, useCallback } from "react";
import {
  Loader2, MessageSquare, Clock, ArrowLeft, Send, ChevronDown, Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import Header from "../components/layout/Header";
import { PageContainer, Pagination } from "../components/ui";
import ConfirmModal from "../components/ui/ConfirmModal";
import {
  getMyContactRequests,
  getContactRequestDetail,
  replyToContactRequest,
  deleteContactRequest,
} from "../api/contact";

const STATUS_STYLES = {
  OPEN: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  IN_PROGRESS: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  RESOLVED: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  CLOSED: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};
const STATUS_LABELS = { OPEN: "Open", IN_PROGRESS: "In Progress", RESOLVED: "Resolved", CLOSED: "Closed" };
const TARGET_LABELS = { PRODUCT_SUPPORT: "Foulpraisal Support", ORG_ADMIN: "Organization Admin" };

export default function RequestHistory() {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);
  const [expandedId, setExpandedId] = useState(null);

  const fetchData = useCallback((p = 1) => {
    setLoading(true);
    getMyContactRequests({ page: p })
      .then(({ data }) => {
        setRequests(data.results || []);
        setTotalPages(data.total_pages || 1);
        setCount(data.count || 0);
        setPage(data.page || p);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(1); }, [fetchData]);

  if (!user) return null;

  return (
    <>
      <Header title="Request History" />
      <PageContainer className="space-y-5">
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track and follow up on your submitted contact requests.
          </p>
          <Link
            to="/app/contact"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={13} /> Contact Us
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={24} className="animate-spin text-blue-500" />
          </div>
        ) : requests.length === 0 ? (
          <div className="app-section-card flex flex-col items-center justify-center py-16 text-center">
            <MessageSquare size={36} className="text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">No requests yet</p>
            <p className="text-xs text-slate-400 mt-1">
              When you submit a contact or support request, it will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="app-section-card divide-y divide-slate-100 dark:divide-slate-700">
              {requests.map((req) => (
                <RequestRow
                  key={req.id}
                  req={req}
                  expanded={expandedId === req.id}
                  onToggle={() => setExpandedId((prev) => (prev === req.id ? null : req.id))}
                  onRefresh={() => fetchData(page)}
                />
              ))}
            </div>

            <Pagination page={page} totalPages={totalPages} count={count} onPageChange={fetchData} />
          </>
        )}
      </PageContainer>
    </>
  );
}

/* ─── Single request row with expandable detail ──────────── */

function RequestRow({ req, expanded, onToggle, onRefresh }) {
  const [detail, setDetail] = useState(null);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [currentStatus, setCurrentStatus] = useState(req.status);

  const replies = detail?.replies || [];

  useEffect(() => {
    if (expanded) {
      setLoadingReplies(true);
      getContactRequestDetail(req.id)
        .then(({ data }) => {
          setDetail(data);
          setCurrentStatus(data.status);
        })
        .finally(() => setLoadingReplies(false));
    }
  }, [expanded, req.id]);

  const handleSendReply = async () => {
    if (!replyText.trim()) return;
    setSending(true);
    try {
      const { data: replyData } = await replyToContactRequest(req.id, replyText.trim());
      setReplyText("");
      // Update local status if it changed (e.g. RESOLVED → IN_PROGRESS)
      if (replyData.status_changed && replyData.new_status) {
        setCurrentStatus(replyData.new_status);
      }
      const { data } = await getContactRequestDetail(req.id);
      setDetail(data);
      setCurrentStatus(data.status);
      if (onRefresh) onRefresh();
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteContactRequest(req.id);
      setShowDeleteModal(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      const msg = err.response?.data?.detail || "Failed to delete request.";
      setDeleteError(msg);
      setDeleting(false);
    }
  };

  const isClosed = currentStatus === "CLOSED";
  const isResolved = currentStatus === "RESOLVED";
  const canReply = !isClosed;
  const canDelete = replies.length === 0;

  return (
    <div className="px-5 py-4">
      {/* Summary row */}
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 text-left">
        <ChevronDown
          size={14}
          className={`shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{req.subject}</span>
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_STYLES[currentStatus]}`}>
              {STATUS_LABELS[currentStatus]}
            </span>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-700 dark:text-slate-400">
              {TARGET_LABELS[req.target_type] || req.target_type}
            </span>
            {req.reply_count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-900/30 dark:text-blue-300">
                <MessageSquare size={9} /> {req.reply_count} {req.reply_count === 1 ? "reply" : "replies"}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Clock size={11} />
            {new Date(req.created_at).toLocaleDateString()}
            {req.updated_at !== req.created_at && (
              <span className="text-slate-400">&middot; Updated {new Date(req.updated_at).toLocaleDateString()}</span>
            )}
          </p>
        </div>
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="mt-3 ml-7 space-y-3">
          {/* Original message */}
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
            <p className="mb-1 text-xs text-slate-500 dark:text-slate-400">
              <strong>Category:</strong> {req.category}
            </p>
            <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{req.message}</p>
          </div>

          {/* Replies */}
          {loadingReplies ? (
            <div className="flex items-center gap-2 py-3 text-xs text-slate-400">
              <Loader2 size={14} className="animate-spin" /> Loading replies…
            </div>
          ) : replies.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Replies ({replies.length})</p>
              {replies.map((reply) => (
                <div key={reply.id} className="rounded-lg border border-slate-100 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{reply.author_name}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-700">{reply.author_role}</span>
                    <span className="ml-auto">{new Date(reply.created_at).toLocaleString()}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{reply.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">No replies yet.</p>
          )}

          {/* Follow-up input */}
          {canReply ? (
            <div className="space-y-2">
              {isResolved && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  This request is marked as resolved. Sending a reply will automatically reopen it.
                </p>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSendReply()}
                  placeholder="Add a follow-up…"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
                />
                <button
                  onClick={handleSendReply}
                  disabled={!replyText.trim() || sending}
                  className="flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition disabled:opacity-50"
                >
                  {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  Send
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-700 dark:bg-slate-800">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                This request is closed. Please create a new request if you still need help.
              </p>
              <Link
                to="/app/contact"
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition"
              >
                Create New Request
              </Link>
            </div>
          )}

          {/* Delete — only when no replies exist */}
          {canDelete && (
            <div className="flex justify-end">
              <button
                onClick={() => setShowDeleteModal(true)}
                className="flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/20 transition"
              >
                <Trash2 size={12} /> Delete Request
              </button>
            </div>
          )}

          <ConfirmModal
            open={showDeleteModal}
            onClose={() => { setShowDeleteModal(false); setDeleteError(""); }}
            onConfirm={handleDelete}
            title="Delete Request?"
            body={deleteError || "This will permanently delete this request. This action cannot be undone."}
            confirmText="Delete"
            variant="danger"
            loading={deleting}
          />
        </div>
      )}
    </div>
  );
}
