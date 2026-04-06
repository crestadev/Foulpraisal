import { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  MessageSquare,
  Mail,
  Building2,
  Clock,
  ChevronDown,
  Filter,
  Send,
  MessageCircle,
  Trash2,
  Search,
} from "lucide-react";
import {
  getOwnerContactRequests,
  getOwnerAllContactRequests,
  updateOwnerContactRequestStatus,
  getContactRequestDetail,
  replyToContactRequest,
  deleteContactRequest,
} from "../../api/contact";
import { PageContainer, SectionCard } from "../../components/ui";
import { Pagination } from "../../components/ui";
import ConfirmModal from "../../components/ui/ConfirmModal";

const STATUS_OPTIONS = ["OPEN", "CLOSED"];

const STATUS_STYLES = {
  OPEN: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  CLOSED: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};

const STATUS_LABELS = {
  OPEN: "Open",
  CLOSED: "Closed",
};

const TABS = [
  { key: "support", label: "Product Support" },
  { key: "organization", label: "Organization" },
  { key: "all", label: "All Messages" },
];

export default function OwnerSupportMessages() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [activeTab, setActiveTab] = useState("support");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const params = { page: p };
      if (search.trim()) params.search = search.trim();
      const { data } = activeTab === "support"
        ? await getOwnerContactRequests(params)
        : await getOwnerAllContactRequests(params);
      setRequests(data.results || []);
      setTotalPages(data.total_pages || 1);
      setCount(data.count || 0);
      setPage(data.page || p);
    } finally {
      setLoading(false);
    }
  }, [activeTab, search]);

  useEffect(() => {
    fetchData(1);
  }, [fetchData]);

  const handleStatusChange = async (pk, newStatus) => {
    setUpdatingId(pk);
    try {
      const { data } = await updateOwnerContactRequestStatus(pk, newStatus);
      setRequests((prev) =>
        prev.map((r) => (r.id === pk ? { ...r, ...data } : r))
      );
    } finally {
      setUpdatingId(null);
    }
  };

  // Filter by tab type and status
  let filtered = requests;
  if (activeTab === "organization") {
    filtered = filtered.filter((r) => r.target_type === "ORG_ADMIN");
  }
  if (statusFilter) {
    filtered = filtered.filter((r) => r.status === statusFilter);
  }

  // Group by organization for the "Organization" tab
  const groupedByOrg = activeTab === "organization"
    ? filtered.reduce((acc, req) => {
        const org = req.sender_organization_name || "No Organization";
        if (!acc[org]) acc[org] = [];
        acc[org].push(req);
        return acc;
      }, {})
    : null;

  const counts = {
    total: requests.length,
    open: requests.filter((r) => r.status === "OPEN").length,
  };

  if (loading) {
    return (
      <PageContainer>
        <div className="flex justify-center py-20">
          <Loader2 size={28} className="animate-spin text-blue-500" />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare size={22} className="text-amber-500" />
            Support Messages
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {counts.total} total &middot; {counts.open} open
          </p>
        </div>

        {/* Search + Status filter */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, subject…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500 min-w-[200px]"
            />
          </div>
          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
      </div>

      {/* Tabs */}
      <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setActiveTab(tab.key); setExpandedId(null); setPage(1); }}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeTab === tab.key
                ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <SectionCard>
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-slate-400">
            <MessageSquare size={36} className="mx-auto mb-3 opacity-40" />
            <p className="text-sm">No support messages found.</p>
          </div>
        ) : groupedByOrg ? (
          // Grouped view for Organization tab
          <div className="divide-y divide-slate-100 dark:divide-slate-700">
            {Object.entries(groupedByOrg).map(([orgName, orgRequests]) => (
              <div key={orgName} className="py-3 px-5">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200">
                  <Building2 size={14} className="text-slate-400" />
                  {orgName}
                  <span className="text-xs font-normal text-slate-400">
                    ({orgRequests.length})
                  </span>
                </h3>
                <div className="space-y-1 ml-1">
                  {orgRequests.map((req) => (
                    <RequestRow
                      key={req.id}
                      req={req}
                      expanded={expandedId === req.id}
                      onToggle={() =>
                        setExpandedId((prev) => (prev === req.id ? null : req.id))
                      }
                      onStatusChange={handleStatusChange}
                      updatingId={updatingId}
                      showTarget={false}
                      onReplyAdded={fetchData}
                      onDeleted={fetchData}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          // Flat list for Support and All tabs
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
                showTarget={activeTab === "all"}
                onReplyAdded={fetchData}
                onDeleted={fetchData}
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
  );
}

const TARGET_LABELS = {
  PRODUCT_SUPPORT: "Product Support",
  ORG_ADMIN: "Org Admin",
};

function RequestRow({ req, expanded, onToggle, onStatusChange, updatingId, showTarget, onReplyAdded, onDeleted }) {
  const [replies, setReplies] = useState([]);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteContactRequest(req.id);
      setShowDeleteModal(false);
      if (onDeleted) onDeleted();
    } catch {
      setDeleting(false);
    }
  };

  // Load replies when expanded
  useEffect(() => {
    if (expanded) {
      setLoadingReplies(true);
      getContactRequestDetail(req.id)
        .then(({ data }) => setReplies(data.replies || []))
        .finally(() => setLoadingReplies(false));
    }
  }, [expanded, req.id]);

  const handleSendReply = async () => {
    if (!replyText.trim()) return;
    setSending(true);
    try {
      await replyToContactRequest(req.id, replyText.trim());
      setReplyText("");
      // Reload replies
      const { data } = await getContactRequestDetail(req.id);
      setReplies(data.replies || []);
      if (onReplyAdded) onReplyAdded();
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
                STATUS_STYLES[req.status]
              }`}
            >
              {STATUS_LABELS[req.status]}
            </span>
            {showTarget && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                {TARGET_LABELS[req.target_type] || req.target_type}
              </span>
            )}
            {(req.reply_count > 0) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-900/30 dark:text-blue-300">
                <MessageCircle size={9} /> {req.reply_count}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <Mail size={11} /> {req.sender_name || "Anonymous"} ({req.sender_email})
            </span>
            {req.sender_organization_name && (
              <span className="flex items-center gap-1">
                <Building2 size={11} /> {req.sender_organization_name}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Clock size={11} />{" "}
              {new Date(req.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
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
              {req.sender_role && (
                <span>
                  <strong>Role:</strong> {req.sender_role}
                </span>
              )}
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
                    <span className="ml-auto">
                      {new Date(reply.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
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
          {req.status !== "CLOSED" && (
            <div className="flex gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && !e.shiftKey && handleSendReply()
                }
                placeholder="Type a reply…"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
              />
              <button
                onClick={handleSendReply}
                disabled={!replyText.trim() || sending}
                className="flex items-center gap-1 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 transition disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                Send
              </button>
            </div>
          )}

          {/* Status change */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Update status:
            </span>
            {STATUS_OPTIONS.map((s) => (
              <button
                key={s}
                disabled={req.status === s || updatingId === req.id}
                onClick={() => onStatusChange(req.id, s)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  req.status === s
                    ? "bg-amber-600 text-white cursor-default"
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
