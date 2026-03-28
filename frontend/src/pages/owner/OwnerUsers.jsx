import { useState, useEffect, useCallback } from "react";
import { Search, UserMinus, CheckCircle, Trash2, Crown, Loader2, Users, Eye, X, EyeOff, Shield } from "lucide-react";
import { listAllUsers, userAction, getUserDetail } from "../../api/organization";
import { PageContainer, SectionCard, ConfirmModal, Pagination, UserAvatar } from "../../components/ui";
import { formatDate } from "../../utils/format";

function HiddenField() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-400 dark:bg-slate-700 dark:text-slate-500">
      <EyeOff size={11} /> Hidden by user preference
    </span>
  );
}

const ACTION_META = {
  deactivate: { title: "Deactivate user", body: "This user will no longer be able to sign in until reactivated.", btn: "Deactivate", variant: "warning" },
  reactivate: { title: "Reactivate user", body: "This user will be able to sign in again.", btn: "Reactivate", variant: "warning" },
  remove: { title: "Remove from organization", body: "This will unlink the user from their organization and revoke all roles. The user account will remain but without organization access.", btn: "Remove", variant: "danger" },
};

export default function OwnerUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", msg: "" });
  const [confirm, setConfirm] = useState({ open: false, title: "", body: "", confirmText: "", variant: "danger", onConfirm: null });
  const closeConfirm = () => setConfirm((s) => ({ ...s, open: false }));

  // User detail drawer
  const [detailUser, setDetailUser] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchUsers = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const { data } = await listAllUsers({ page: p });
      setUsers(data.results || []);
      setTotalPages(data.total_pages || 1);
      setCount(data.count || 0);
      setPage(data.page || p);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(1); }, [fetchUsers]);

  const handleAction = (id, action) => {
    const meta = ACTION_META[action];
    setConfirm({
      open: true,
      title: meta.title,
      body: meta.body,
      confirmText: meta.btn,
      variant: meta.variant || "danger",
      onConfirm: async () => {
        closeConfirm();
        setActionLoading(true);
        setFeedback({ type: "", msg: "" });
        try {
          const { data } = await userAction(id, action);
          setFeedback({ type: "success", msg: data.detail || "Action completed." });
          fetchUsers();
        } catch (err) {
          const msg = err.response?.data?.detail || `Failed to ${action} user.`;
          setFeedback({ type: "error", msg });
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleDelete = (user) => {
    const isPrimary = user.is_primary_owner;
    setConfirm({
      open: true,
      title: isPrimary ? "Delete primary organization owner" : "Delete user permanently",
      body: isPrimary
        ? `This user is the primary organization owner. Deleting this account will permanently delete the organization "${user.organization_name}" and all associated users and data. This cannot be undone.`
        : `This will permanently delete the user "${user.username}" and all their data. This cannot be undone.`,
      confirmText: "Delete permanently",
      variant: "danger",
      onConfirm: async () => {
        closeConfirm();
        setActionLoading(true);
        setFeedback({ type: "", msg: "" });
        try {
          const { data } = await userAction(user.id, "delete");
          const msg = typeof data.detail === "string"
            ? data.detail
            : data.detail?.was_primary_owner
              ? `User "${data.detail.user_deleted}" and organization "${data.detail.organization_deleted?.organization_name}" permanently deleted.`
              : `User "${data.detail?.user_deleted}" permanently deleted.`;
          setFeedback({ type: "success", msg });
          fetchUsers();
        } catch (err) {
          const msg = err.response?.data?.detail || "Failed to delete user.";
          setFeedback({ type: "error", msg });
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const openDetail = async (id) => {
    setDetailLoading(true);
    setDetailUser(null);
    try {
      const { data } = await getUserDetail(id);
      setDetailUser(data);
    } catch {
      setDetailUser(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const filtered = users.filter(
    (u) =>
      u.username.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
  );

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
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">All Users</h1>

      {feedback.msg && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${
          feedback.type === "success"
            ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300"
            : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
        }`}>
          {feedback.msg}
        </div>
      )}

      <div className="relative max-w-md">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search users…"
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
        />
      </div>

      <SectionCard>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                <th className="pb-3 font-medium">Username</th>
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Organization</th>
                <th className="pb-3 font-medium">Role</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium">Joined</th>
                <th className="pb-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {filtered.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                  <td className="py-3 font-medium text-slate-900 dark:text-white">
                    <span className="flex items-center gap-2">
                      <UserAvatar src={u.profile_picture_url} name={u.username} size="sm" />
                      {u.username}
                      {u.is_primary_owner && (
                        <Crown size={12} className="text-amber-500" title="Primary Organization Owner" />
                      )}
                    </span>
                  </td>
                  <td className="py-3 text-slate-600 dark:text-slate-300">{u.email}</td>
                  <td className="py-3 text-slate-500 dark:text-slate-400">{u.organization_name || "—"}</td>
                  <td className="py-3">
                    <span className="rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {u.role_name || u.role || "—"}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                      u.is_active_member ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                    }`}>
                      {u.is_active_member ? "Active" : "Deactivated"}
                    </span>
                  </td>
                  <td className="py-3 text-xs text-slate-500 dark:text-slate-400">{formatDate(u.date_joined)}</td>
                  <td className="py-3">
                    <div className="flex gap-1">
                      <button
                        onClick={() => openDetail(u.id)}
                        disabled={actionLoading}
                        className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50"
                        title="View details"
                      >
                        <Eye size={14} />
                      </button>
                      {u.is_active_member ? (
                        <button
                          onClick={() => handleAction(u.id, "deactivate")}
                          disabled={actionLoading}
                          className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-50"
                          title="Deactivate"
                        >
                          <UserMinus size={14} />
                        </button>
                      ) : (
                        <button
                          onClick={() => handleAction(u.id, "reactivate")}
                          disabled={actionLoading}
                          className="rounded p-1 text-slate-400 hover:bg-green-50 hover:text-green-600 disabled:opacity-50"
                          title="Reactivate"
                        >
                          <CheckCircle size={14} />
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(u)}
                        disabled={actionLoading}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        title={u.is_primary_owner ? "Delete user + organization" : "Delete user"}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <Users size={36} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm text-slate-400 dark:text-slate-500">No users found.</p>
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
          onPageChange={fetchUsers}
          className="mt-4"
        />
      </SectionCard>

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

      {/* User detail drawer */}
      {(detailUser || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => { setDetailUser(null); setDetailLoading(false); }}>
          <div
            className="h-full w-full max-w-sm overflow-y-auto bg-white shadow-2xl dark:bg-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-700">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">User Details</h2>
              <button onClick={() => { setDetailUser(null); setDetailLoading(false); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300 transition">
                <X size={16} />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex justify-center py-20">
                <Loader2 size={22} className="animate-spin text-blue-500" />
              </div>
            ) : detailUser ? (
              <div className="px-5 py-4 space-y-4">
                {/* Profile card */}
                <div className="flex items-center gap-3.5">
                  <UserAvatar src={detailUser.profile_picture_url} name={detailUser.username} size="lg" />
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                      {detailUser.username}
                      {detailUser.is_primary_owner && <Crown size={13} className="text-amber-500 shrink-0" title="Primary Organization Owner" />}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                        <Shield size={10} /> {detailUser.role_name || detailUser.role || "—"}
                      </span>
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        detailUser.is_active_member
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                          : "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                      }`}>
                        {detailUser.is_active_member ? "Active" : "Deactivated"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Contact section */}
                <div>
                  <h4 className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Contact</h4>
                  <div className="rounded-lg border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
                    <div className="px-3.5 py-2.5">
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">Email</p>
                      <p className="text-sm text-slate-800 dark:text-slate-100">{detailUser.email}</p>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">Full Name</p>
                      {detailUser.name_hidden
                        ? <HiddenField />
                        : <p className="text-sm text-slate-800 dark:text-slate-100">{[detailUser.first_name, detailUser.last_name].filter(Boolean).join(" ") || "—"}</p>
                      }
                    </div>
                    <div className="px-3.5 py-2.5">
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-0.5">Phone</p>
                      {detailUser.phone_hidden
                        ? <HiddenField />
                        : <p className="text-sm text-slate-800 dark:text-slate-100">{detailUser.phone || "—"}</p>
                      }
                    </div>
                  </div>
                </div>

                {/* Organization section */}
                <div>
                  <h4 className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Organization</h4>
                  <div className="rounded-lg border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
                    <div className="flex items-center justify-between px-3.5 py-2.5">
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">Organization</p>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{detailUser.organization_name || "—"}</p>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2.5">
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">Joined</p>
                      <p className="text-sm text-slate-700 dark:text-slate-200">{formatDate(detailUser.date_joined)}</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
