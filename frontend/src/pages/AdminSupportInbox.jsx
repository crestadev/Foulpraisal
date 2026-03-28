import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  Mail,
  Clock,
  ChevronDown,
  Filter,
  Send,
  MessageCircle,
  CheckCircle,
  Inbox,
  Trash2,
} from "lucide-react";
import {
  getOrgContactRequests,
  updateOrgContactRequestStatus,
  getContactRequestDetail,
  replyToContactRequest,
  deleteContactRequest,
} from "../api/contact";
import Header from "../components/layout/Header";
import { PageContainer, SectionCard } from "../components/ui";
import { Pagination } from "../components/ui";
import ConfirmModal from "../components/ui/ConfirmModal";

const STATUS_OPTIONS = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

const STATUS_STYLES = {
  OPEN: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  IN_PROGRESS: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  RESOLVED: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  CLOSED: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};

const STATUS_LABELS = {
  OPEN: "Open",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export default function AdminSupportInbox() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [feedback, setFeedback] = useState({ type: "", msg: "" });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const { data } = await getOrgContactRequests({ page: p });
      setRequests(data.results || []);
      setTotalPages(data.total_pages || 1);
      setCount(data.count || 0);
      setPage(data.page || p);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(1);
  }, [fetchData]);

  const handleStatusChange = async (pk, newStatus) => {
    setUpdatingId(pk);
    setFeedback({ type: "", msg: "" });
    try {
      const { data } = await updateOrgContactRequestStatus(pk, newStatus);
      setRequests((prev) =>
        prev.map((r) => (r.id === pk ? { ...r, ...data } : r))
      );
    } catch (err) {
      const msg = err.response?.data?.detail || "Failed to update status.";
      setFeedback({ type: "error", msg });
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = statusFilter
    ? requests.filter((r) => r.status === statusFilter)
    : requests;

  const counts = {
    total: requests.length,
    open: requests.filter((r) => r.status === "OPEN").length,
    in_progress: requests.filter((r) => r.status === "IN_PROGRESS").length,
  };

  if (loading) {
    return (
      <>
        <Header title="Support Inbox" />
        <PageContainer>
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-500" />
          </div>
        </PageContainer>
      </>
    );
  }

  return (
    <>
      <Header title="Support Inbox" />
      <PageContainer className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Messages from your organization's members &middot;{" "}
              {counts.total} total &middot; {counts.open} open &middot;{" "}
              {counts.in_progress} in progress
            </p>
          </div>

          {/* Status filter */}
          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {feedback.msg && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              feedback.type === "success"
                ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300"
                : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
            }`}
          >
            {feedback.msg}
          </div>
        )}

        <SectionCard>
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <Inbox size={36} className="mx-auto mb-3 opacity-40" />
              <p className="text-sm">No support messages found.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700">
              {filtered.map((req) => (
                <RequestRow
                  key={req.id}
                  req={req}
                  expanded={expandedId === req.id}
                  onToggle={() =>
                    setExpandedId((prev) => (prev === req.id ? null : req.id))
                  }
                  onStatusChange={handleStatusChange}
                  updatingId={updatingId}
                  onReplyAdded={() => fetchData(page)}
                  onFeedback={setFeedback}
                  onDeleted={() => fetchData(page)}
                />
              ))}
            </div>
          )}

          <Pagination
            page={page}
            totalPages={totalPages}
            count={count}
            onPageChange={fetchData}
            className="mt-4"
          />
        </SectionCard>
      </PageContainer>
    </>
  );
}

/* ─── Expandable Request Row ────────────────────────────────── */

function RequestRow({
  req,
  expanded,
  onToggle,
  onStatusChange,
  updatingId,
  onReplyAdded,
  onFeedback,
  onDeleted,
}) {
  const [detail, setDetail] = useState(null);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [currentStatus, setCurrentStatus] = useState(req.status);

  const replies = detail?.replies || [];

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteContactRequest(req.id);
      setShowDeleteModal(false);
      if (onDeleted) onDeleted();
    } catch {
      onFeedback({ type: "error", msg: "Failed to delete request." });
      setDeleting(false);
    }
  };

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

  // Keep local status in sync when parent req changes (e.g. after status button click)
  useEffect(() => {
    setCurrentStatus(req.status);
  }, [req.status]);

  const handleSendReply = async () => {
    if (!replyText.trim()) return;
    setSending(true);
    onFeedback({ type: "", msg: "" });
    try {
      const { data: replyData } = await replyToContactRequest(req.id, replyText.trim());
      setReplyText("");
      const { data } = await getContactRequestDetail(req.id);
      setDetail(data);
      setCurrentStatus(data.status);
      let msg = "Reply sent successfully. Email notification sent to the sender.";
      if (replyData.status_changed) {
        msg += ` Status updated to ${STATUS_LABELS[replyData.new_status] || replyData.new_status}.`;
      }
      onFeedback({ type: "success", msg });
      if (onReplyAdded) onReplyAdded();
    } catch {
      onFeedback({ type: "error", msg: "Failed to send reply." });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="px-5 py-4">
      {/* Summary row */}
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 text-left"
      >
        <ChevronDown
          size={16}
          className={`shrink-0 text-slate-400 transition-transform ${
            expanded ? "rotate-180" : ""
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
              {req.subject}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                STATUS_STYLES[currentStatus]
              }`}
            >
              {STATUS_LABELS[currentStatus]}
            </span>
            {req.reply_count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-900/30 dark:text-blue-300">
                <MessageCircle size={9} /> {req.reply_count}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <Mail size={11} /> {req.sender_name || "Anonymous"} ({req.sender_email})
            </span>
            {req.sender_role && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-700">
                {req.sender_role}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Clock size={11} />{" "}
              {new Date(req.created_at).toLocaleDateString()}
            </span>
          </div>
        </div>
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="mt-3 ml-7 space-y-3">
          {/* Original message */}
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                <strong>Category:</strong> {req.category}
              </span>
            </div>
            <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
              {req.message}
            </p>
          </div>

          {/* Reply thread */}
          {loadingReplies ? (
            <div className="flex items-center gap-2 py-3 text-xs text-slate-400">
              <Loader2 size={14} className="animate-spin" /> Loading replies…
            </div>
          ) : replies.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Replies ({replies.length})
              </p>
              {replies.map((reply) => (
                <div
                  key={reply.id}
                  className="rounded-lg border border-slate-100 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {reply.author_name}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-700">
                      {reply.author_role}
                    </span>
                    {reply.email_sent && (
                      <span className="flex items-center gap-0.5 text-green-600 dark:text-green-400">
                        <CheckCircle size={9} /> email sent
                      </span>
                    )}
                    <span className="ml-auto">
                      {new Date(reply.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
                    {reply.message}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {/* Reply input */}
          {currentStatus !== "CLOSED" && (
            <div className="flex gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && !e.shiftKey && handleSendReply()
                }
                placeholder="Type a reply…"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
              />
              <button
                onClick={handleSendReply}
                disabled={!replyText.trim() || sending}
                className="flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                Reply
              </button>
            </div>
          )}

          {/* Status change */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Update status:
            </span>
            {STATUS_OPTIONS.map((s) => (
              <button
                key={s}
                disabled={currentStatus === s || updatingId === req.id}
                onClick={() => onStatusChange(req.id, s)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  currentStatus === s
                    ? "bg-blue-600 text-white cursor-default"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                } disabled:opacity-50`}
              >
                {updatingId === req.id ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  STATUS_LABELS[s]
                )}
              </button>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => setShowDeleteModal(true)}
              className="flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/20 transition"
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>

          <ConfirmModal
            open={showDeleteModal}
            onClose={() => setShowDeleteModal(false)}
            onConfirm={handleDelete}
            title="Delete Request?"
            body="This will permanently delete this request and all its replies. This action cannot be undone."
            confirmText="Delete"
            variant="danger"
            loading={deleting}
          />
        </div>
      )}
    </div>
  );
}
