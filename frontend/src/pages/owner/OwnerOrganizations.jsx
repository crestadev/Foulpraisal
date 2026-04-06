import { useState, useEffect, useCallback } from "react";
import { Building2, Search, Ban, CheckCircle, Trash2, Loader2, Filter, X } from "lucide-react";
import { listAllOrganizations, getOrganizationDetail, orgAction } from "../../api/organization";
import { PageContainer, SectionCard, ConfirmModal, Pagination } from "../../components/ui";
import { formatDate } from "../../utils/format";

export default function OwnerOrganizations() {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);
  const [detail, setDetail] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", msg: "" });
  const [confirm, setConfirm] = useState({ open: false, title: "", body: "", confirmText: "", variant: "danger", onConfirm: null });
  const closeConfirm = () => setConfirm((s) => ({ ...s, open: false }));

  const fetchOrgs = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const params = { page: p };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const { data } = await listAllOrganizations(params);
      setOrgs(data.results || []);
      setTotalPages(data.total_pages || 1);
      setCount(data.count || 0);
      setPage(data.page || p);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => { fetchOrgs(1); }, [fetchOrgs]);

  const showDetail = async (id) => {
    const { data } = await getOrganizationDetail(id);
    setDetail(data);
  };

  const handleAction = (id, action) => {
    const org = orgs.find((o) => o.id === id);
    const orgName = org?.name || "this organization";

    if (action === "delete") {
      setConfirm({
        open: true,
        title: "Delete organization permanently",
        body: `This action will permanently delete "${orgName}", all members, matches, invitations, support threads, and related data. This cannot be undone.`,
        confirmText: "Delete permanently",
        variant: "danger",
        onConfirm: async () => {
          closeConfirm();
          setActionLoading(true);
          setFeedback({ type: "", msg: "" });
          try {
            const { data } = await orgAction(id, "delete");
            setFeedback({ type: "success", msg: data.detail || `Organization "${orgName}" deleted.` });
            setDetail(null);
            fetchOrgs();
          } catch (err) {
            const msg = err.response?.data?.detail || "Failed to delete organization.";
            setFeedback({ type: "error", msg });
          } finally {
            setActionLoading(false);
          }
        },
      });
      return;
    }

    const label = action === "suspend" ? "Suspend" : "Reactivate";
    const body = action === "suspend"
      ? `This organization and its members will lose access until reactivated.`
      : `This organization and its members will regain access.`;
    setConfirm({
      open: true,
      title: `${label} organization`,
      body,
      confirmText: label,
      variant: action === "suspend" ? "warning" : "danger",
      onConfirm: async () => {
        closeConfirm();
        setActionLoading(true);
        setFeedback({ type: "", msg: "" });
        try {
          await orgAction(id, action);
          fetchOrgs();
        } catch (err) {
          const msg = err.response?.data?.detail || `Failed to ${action} organization.`;
          setFeedback({ type: "error", msg });
        } finally {
          setActionLoading(false);
        }
      },
    });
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
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">All Organizations</h1>

      {feedback.msg && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${
          feedback.type === "success"
            ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300"
            : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
        }`}>
          {feedback.msg}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organizations…"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
          />
        </div>
        <div className="relative">
          <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        {(search || statusFilter) && (
          <button
            onClick={() => { setSearch(""); setStatusFilter(""); }}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <X size={14} /> Clear
          </button>
        )}
      </div>

      <SectionCard>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                <th className="pb-3 font-medium">Organization</th>
                <th className="pb-3 font-medium">Slug</th>
                <th className="pb-3 font-medium">Owner</th>
                <th className="pb-3 font-medium">Active</th>
                <th className="pb-3 font-medium">Created</th>
                <th className="pb-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {orgs.map((org) => (
                <tr key={org.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                  <td className="py-3 font-medium text-slate-900 dark:text-white flex items-center gap-2">
                    <Building2 size={14} className="text-slate-400" /> {org.name}
                  </td>
                  <td className="py-3 text-slate-500 dark:text-slate-400">{org.slug}</td>
                  <td className="py-3 text-slate-500 dark:text-slate-400 text-xs">{org.owner_username || "—"}</td>
                  <td className="py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${org.is_active ? "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300" : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"}`}>
                      {org.is_active ? "Active" : "Suspended"}
                    </span>
                  </td>
                  <td className="py-3 text-xs text-slate-500 dark:text-slate-400">{formatDate(org.created_at)}</td>
                  <td className="py-3">
                    <div className="flex gap-2">
                      <button onClick={() => showDetail(org.id)} className="text-xs font-medium text-blue-600 hover:underline">
                        Details
                      </button>
                      {org.is_active ? (
                        <button
                          onClick={() => handleAction(org.id, "suspend")}
                          disabled={actionLoading}
                          className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 hover:underline disabled:opacity-50"
                        >
                          <Ban size={12} /> Suspend
                        </button>
                      ) : (
                        <button
                          onClick={() => handleAction(org.id, "reactivate")}
                          disabled={actionLoading}
                          className="inline-flex items-center gap-1 text-xs font-medium text-green-600 hover:underline disabled:opacity-50"
                        >
                          <CheckCircle size={12} /> Reactivate
                        </button>
                      )}
                      <button
                        onClick={() => handleAction(org.id, "delete")}
                        disabled={actionLoading}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {orgs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <Building2 size={36} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm text-slate-400 dark:text-slate-500">No organizations found.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          totalPages={totalPages}
          count={count}
          onPageChange={fetchOrgs}
          className="mt-4"
        />
      </SectionCard>

      {/* Detail Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setDetail(null)}>
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-800 p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{detail.organization?.name}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{detail.organization?.slug}</p>
            {detail.owner_username && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Primary owner: <span className="font-semibold text-slate-700 dark:text-slate-200">{detail.owner_username}</span>
              </p>
            )}

            {detail.subscription && (
              <div className="mt-4 rounded-lg bg-blue-50 dark:bg-blue-900/30 p-3">
                <p className="text-sm font-medium text-blue-900 dark:text-blue-200">Plan: {detail.subscription.plan_name}</p>
                <p className="text-xs text-blue-700 dark:text-blue-300">Status: {detail.subscription.status}</p>
              </div>
            )}

            {detail.members?.length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Members ({detail.members.length})</p>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {detail.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-700 px-3 py-2 text-sm">
                      <span className="text-slate-900 dark:text-white">
                        {m.username}
                        {m.id === detail.owner_id && (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                            Owner
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{m.email}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button onClick={() => setDetail(null)} className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
              Close
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirm.open}
        onClose={closeConfirm}
        onConfirm={confirm.onConfirm}
        title={confirm.title}
        body={confirm.body}
        confirmText={confirm.confirmText}
        variant={confirm.variant}
        loading={actionLoading}
      />
    </PageContainer>
  );
}
