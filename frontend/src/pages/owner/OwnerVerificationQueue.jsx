import { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck, CheckCircle, XCircle, Loader2, FileText, ExternalLink, ChevronLeft, Search,
} from "lucide-react";
import {
  getVerificationQueue, getVerificationDetail, verificationAction,
} from "../../api/organization";
import { PageContainer, SectionCard, Pagination } from "../../components/ui";

const STATUS_BADGES = {
  pending:  { label: "Pending",  cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" },
  approved: { label: "Approved", cls: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300" },
  rejected: { label: "Rejected", cls: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" },
};

function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function OwnerVerificationQueue() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", msg: "" });
  const [reviewNote, setReviewNote] = useState("");

  const fetchQueue = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const params = { page: p };
      if (statusFilter) params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const { data } = await getVerificationQueue(params);
      setItems(data.results || []);
      setTotalPages(data.total_pages || 1);
      setPage(data.page || p);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => { fetchQueue(1); }, [fetchQueue]);

  const openDetail = async (id) => {
    const { data } = await getVerificationDetail(id);
    setDetail(data);
    setReviewNote("");
    setFeedback({ type: "", msg: "" });
  };

  const handleAction = async (action) => {
    if (!detail) return;
    setActionLoading(true);
    setFeedback({ type: "", msg: "" });
    try {
      const payload = {};
      if (action === "reject" && reviewNote.trim()) payload.review_note = reviewNote.trim();
      if (action === "approve" && reviewNote.trim()) payload.review_note = reviewNote.trim();
      const { data } = await verificationAction(detail.id, action, payload);
      setFeedback({ type: "success", msg: data.detail || `Request ${action}d.` });
      // refresh detail & list
      try { const r = await getVerificationDetail(detail.id); setDetail(r.data); } catch { /* closed */ }
      fetchQueue(page);
    } catch (err) {
      setFeedback({ type: "error", msg: err.response?.data?.detail || `Failed to ${action}.` });
    } finally {
      setActionLoading(false);
    }
  };

  // ── Detail view ──
  if (detail) {
    const badge = STATUS_BADGES[detail.status] || STATUS_BADGES.pending;
    return (
      <PageContainer className="space-y-5">
        <button
          onClick={() => setDetail(null)}
          className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition"
        >
          <ChevronLeft size={16} /> Back to queue
        </button>

        <SectionCard title="Verification Request" icon={ShieldCheck}>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <Row label="Organization" value={detail.organization_name} />
              <Row label="Submitted By" value={detail.submitted_by_username} />
              <Row label="Type" value={detail.organization_type} />
              <Row label="Contact Email" value={detail.contact_email} />
              {detail.contact_phone && <Row label="Phone" value={detail.contact_phone} />}
              {detail.address && <Row label="Address" value={detail.address} />}
              {detail.website && (
                <div className="flex items-start gap-3 text-sm">
                  <span className="w-28 shrink-0 text-slate-400">Website</span>
                  <a
                    href={detail.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {detail.website} <ExternalLink size={12} />
                  </a>
                </div>
              )}
              <Row label="Status">
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                  {badge.label}
                </span>
              </Row>
              <Row label="Submitted" value={fmtDate(detail.created_at)} />
              {detail.reviewed_at && <Row label="Reviewed" value={fmtDate(detail.reviewed_at)} />}
              {detail.reviewed_by_username && <Row label="Reviewed By" value={detail.reviewed_by_username} />}
            </div>

            <div className="space-y-3">
              {detail.notes && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Applicant Notes</p>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {detail.notes}
                  </div>
                </div>
              )}
              {detail.proof_document_url && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Proof Document</p>
                  <a
                    href={detail.proof_document_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm text-blue-600 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
                  >
                    <FileText size={14} /> View Document
                  </a>
                </div>
              )}
              {detail.review_note && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Review Note</p>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {detail.review_note}
                  </div>
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        {/* Action area — only for pending requests */}
        {detail.status === "pending" && (
          <SectionCard title="Review Action">
            <div className="space-y-4">
              <div>
                <label className="app-label">Review Note (optional)</label>
                <textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Add an optional note for the organization admin…"
                  className="app-input min-h-[70px]"
                />
              </div>
              {feedback.msg && (
                <p className={`text-sm ${feedback.type === "success" ? "text-green-600" : "text-red-600"}`}>
                  {feedback.msg}
                </p>
              )}
              <div className="flex gap-3">
                <button
                  onClick={() => handleAction("approve")}
                  disabled={actionLoading}
                  className="btn-primary bg-green-600 hover:bg-green-700 px-5"
                >
                  {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                  Approve
                </button>
                <button
                  onClick={() => handleAction("reject")}
                  disabled={actionLoading}
                  className="btn-secondary border-red-300 text-red-600 hover:bg-red-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-900/20 px-5"
                >
                  {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                  Reject
                </button>
              </div>
            </div>
          </SectionCard>
        )}
      </PageContainer>
    );
  }

  // ── Queue list ──
  return (
    <PageContainer className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <ShieldCheck size={20} /> Verification Queue
        </h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search organization…"
              className="rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500 min-w-[180px]"
            />
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
            {["pending", "approved", "rejected", ""].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === s
                    ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {s ? s.charAt(0).toUpperCase() + s.slice(1) : "All"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 size={28} className="animate-spin text-amber-500" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-slate-400">
          <ShieldCheck size={40} className="mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm">No verification requests found.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-700">
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Submitted By</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const badge = STATUS_BADGES[item.status] || STATUS_BADGES.pending;
                  return (
                    <tr
                      key={item.id}
                      className="border-b border-slate-50 last:border-0 hover:bg-slate-50 dark:border-slate-700/50 dark:hover:bg-slate-700/30 transition"
                    >
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100">{item.organization_name}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{item.organization_type}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{item.submitted_by_username}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{fmtDate(item.created_at)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => openDetail(item.id)}
                          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <Pagination page={page} totalPages={totalPages} onPageChange={(p) => fetchQueue(p)} />
          )}
        </>
      )}
    </PageContainer>
  );
}

function Row({ label, value, children }) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <span className="w-28 shrink-0 text-slate-400 dark:text-slate-500">{label}</span>
      {children || <span className="text-slate-700 dark:text-slate-300">{value}</span>}
    </div>
  );
}
