import { useState, useEffect, useCallback } from "react";
import {
  UserPlus, Mail, Shield, Search,
  CheckCircle, XCircle, Clock, RefreshCw, Trash2, UserMinus,
  Eye, X, Loader2,
} from "lucide-react";
import { formatDate } from "../utils/format";
import useAccess from "../hooks/useAccess";
import {
  listMembers, listInvitations, createInvitation,
  resendInvitation, revokeInvitation,
  updateMemberRole, deactivateMember, activateMember, removeMember,
  listRoles, getMemberDetail,
  listTeamAssignments, createTeamAssignment, deleteTeamAssignment,
  listAnalystAssignments, createAnalystAssignment, deleteAnalystAssignment,
  listOfficialAssignments, createOfficialAssignment, deleteOfficialAssignment,
} from "../api/organization";
import { listTeams } from "../api/teams";
import { listMatches } from "../api/matches";
import { PageContainer, SectionCard, ConfirmModal, UserAvatar, SubscriptionGateModal } from "../components/ui";
import useSubscriptionGate from "../hooks/useSubscriptionGate";


const STATUS_STYLES = {
  pending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
  accepted: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  expired: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
  revoked: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

export default function Members() {
  const { hasPermission, hasPlanFeature } = useAccess();
  const { isPremium, gate, gateModal } = useSubscriptionGate();
  const [tab, setTab] = useState("members");
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Invite form
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteData, setInviteData] = useState({ email: "", name: "", role_id: "" });
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");
  const [inviting, setInviting] = useState(false);

  // Role change
  const [changingRole, setChangingRole] = useState(null);

  // Member detail drawer
  const [detailMember, setDetailMember] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Team assignment state (for team_manager members)
  const [allTeams, setAllTeams] = useState([]);
  const [memberAssignments, setMemberAssignments] = useState([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  const [assigningTeam, setAssigningTeam] = useState("");

  // Match assignment state (for analyst and referee members)
  const [allMatches, setAllMatches] = useState([]);
  const [memberMatchAssignments, setMemberMatchAssignments] = useState([]);
  const [matchAssignmentsLoading, setMatchAssignmentsLoading] = useState(false);
  const [assigningMatch, setAssigningMatch] = useState("");

  // Confirm modal state
  const [confirmModal, setConfirmModal] = useState({
    open: false, title: "", body: "", confirmText: "", onConfirm: null,
  });
  const closeConfirm = () => setConfirmModal((s) => ({ ...s, open: false }));
  const [actionFeedback, setActionFeedback] = useState({ type: "", msg: "" });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [membersRes, invitationsRes, rolesRes, teamsRes, matchesRes] = await Promise.all([
        listMembers().catch(() => ({ data: [] })),
        listInvitations().catch(() => ({ data: [] })),
        listRoles().catch(() => ({ data: [] })),
        listTeams().catch(() => ({ data: [] })),
        listMatches().catch(() => ({ data: [] })),
      ]);
      setMembers(membersRes.data);
      setInvitations(invitationsRes.data);
      setRoles(rolesRes.data);
      setAllTeams(Array.isArray(teamsRes.data) ? teamsRes.data : teamsRes.data?.results || []);
      const mData = matchesRes.data;
      setAllMatches(Array.isArray(mData) ? mData : mData?.results || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!isPremium) { gate("Member Management"); return; }
    setInviteError("");
    setInviteSuccess("");
    setInviting(true);
    try {
      const res = await createInvitation(inviteData);
      if (res.data?.email_warning) {
        setInviteSuccess(res.data.email_warning);
      } else {
        setInviteSuccess("Invitation sent successfully!");
      }
      setInviteData({ email: "", name: "", role_id: "" });
      setShowInviteForm(false);
      fetchData();
    } catch (err) {
      setInviteError(err.response?.data?.detail || "Failed to send invitation.");
    } finally {
      setInviting(false);
    }
  };

  const handleResend = async (id) => {
    setActionFeedback({ type: "", msg: "" });
    try {
      await resendInvitation(id);
      fetchData();
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to resend invitation." });
    }
  };

  const handleRevoke = async (id) => {
    setConfirmModal({
      open: true,
      title: "Revoke invitation",
      body: "This invitation will no longer be usable.",
      confirmText: "Revoke",
      onConfirm: async () => {
        closeConfirm();
        setActionFeedback({ type: "", msg: "" });
        try {
          await revokeInvitation(id);
          fetchData();
        } catch (err) {
          setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to revoke invitation." });
        }
      },
    });
  };

  const handleRoleChange = async (memberId, roleId) => {
    if (!isPremium) { gate("Member Management"); return; }
    setActionFeedback({ type: "", msg: "" });
    try {
      await updateMemberRole(memberId, roleId);
      setChangingRole(null);
      fetchData();
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to update role." });
    }
  };

  const handleDeactivate = async (id) => {
    if (!isPremium) { gate("Member Management"); return; }
    setConfirmModal({
      open: true,
      title: "Deactivate member",
      body: "This member will no longer be able to sign in until reactivated.",
      confirmText: "Deactivate",
      onConfirm: async () => {
        closeConfirm();
        setActionFeedback({ type: "", msg: "" });
        try {
          await deactivateMember(id);
          fetchData();
        } catch (err) {
          setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to deactivate member." });
        }
      },
    });
  };

  const handleActivate = async (id) => {
    setActionFeedback({ type: "", msg: "" });
    try {
      await activateMember(id);
      fetchData();
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to activate member." });
    }
  };

  const handleRemove = async (id) => {
    if (!isPremium) { gate("Member Management"); return; }
    setConfirmModal({
      open: true,
      title: "Remove member permanently",
      body: "This action permanently removes the member from the system and cannot be undone.",
      confirmText: "Remove permanently",
      onConfirm: async () => {
        closeConfirm();
        setActionFeedback({ type: "", msg: "" });
        try {
          await removeMember(id);
          fetchData();
        } catch (err) {
          setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to remove member." });
        }
      },
    });
  };

  // Org already has an admin — filter org_admin out of role options for invites & role changes
  const hasOrgAdmin = members.some((m) => m.role_name === "org_admin" && m.is_active_member);
  const assignableRoles = hasOrgAdmin ? roles.filter((r) => r.name !== "org_admin") : roles;

  const openDetail = async (id) => {
    setDetailLoading(true);
    setDetailMember(null);
    setMemberAssignments([]);
    setMemberMatchAssignments([]);
    try {
      const { data } = await getMemberDetail(id);
      setDetailMember(data);
      // Fetch team assignments if this member is a team_manager
      if (data.role_name === "team_manager") {
        setAssignmentsLoading(true);
        try {
          const aRes = await listTeamAssignments();
          const filtered = (aRes.data || []).filter((a) => a.user === data.id);
          setMemberAssignments(filtered);
        } catch { /* silent */ }
        setAssignmentsLoading(false);
      }
      // Fetch match assignments if this member is an analyst
      if (data.role_name === "analyst") {
        setMatchAssignmentsLoading(true);
        try {
          const aRes = await listAnalystAssignments();
          const filtered = (aRes.data || []).filter((a) => a.user === data.id);
          setMemberMatchAssignments(filtered);
        } catch { /* silent */ }
        setMatchAssignmentsLoading(false);
      }
      // Fetch match assignments if this member is a referee
      if (data.role_name === "referee") {
        setMatchAssignmentsLoading(true);
        try {
          const aRes = await listOfficialAssignments();
          const filtered = (aRes.data || []).filter((a) => a.user === data.id);
          setMemberMatchAssignments(filtered);
        } catch { /* silent */ }
        setMatchAssignmentsLoading(false);
      }
    } catch {
      setDetailMember(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAssignTeam = async (userId) => {
    if (!assigningTeam) return;
    try {
      await createTeamAssignment({ user: userId, team: parseInt(assigningTeam) });
      setAssigningTeam("");
      // Refresh assignments
      const aRes = await listTeamAssignments();
      const filtered = (aRes.data || []).filter((a) => a.user === userId);
      setMemberAssignments(filtered);
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to assign team." });
    }
  };

  const handleUnassignTeam = async (assignmentId, userId) => {
    try {
      await deleteTeamAssignment(assignmentId);
      setMemberAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to remove assignment." });
    }
  };

  const handleAssignMatch = async (userId) => {
    if (!assigningMatch || !detailMember) return;
    const roleName = detailMember.role_name;
    try {
      const createFn = roleName === "analyst" ? createAnalystAssignment : createOfficialAssignment;
      await createFn({ user: userId, match: parseInt(assigningMatch) });
      setAssigningMatch("");
      // Refresh assignments
      const listFn = roleName === "analyst" ? listAnalystAssignments : listOfficialAssignments;
      const aRes = await listFn();
      const filtered = (aRes.data || []).filter((a) => a.user === userId);
      setMemberMatchAssignments(filtered);
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to assign match." });
    }
  };

  const handleUnassignMatch = async (assignmentId) => {
    if (!detailMember) return;
    const roleName = detailMember.role_name;
    try {
      const deleteFn = roleName === "analyst" ? deleteAnalystAssignment : deleteOfficialAssignment;
      await deleteFn(assignmentId);
      setMemberMatchAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
    } catch (err) {
      setActionFeedback({ type: "error", msg: err.response?.data?.detail || "Failed to remove assignment." });
    }
  };

  const filteredMembers = members.filter(
    (m) =>
      m.username.toLowerCase().includes(search.toLowerCase()) ||
      m.email.toLowerCase().includes(search.toLowerCase())
  );

  const filteredInvitations = invitations.filter(
    (inv) =>
      inv.email.toLowerCase().includes(search.toLowerCase()) ||
      (inv.name || "").toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <PageContainer>
        <div className="flex justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  return (
    <>
    <PageContainer className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Members</h1>

      {actionFeedback.msg && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${
          actionFeedback.type === "success"
            ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300"
            : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
        }`}>
          {actionFeedback.msg}
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
          <button
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              tab === "members" ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
            onClick={() => setTab("members")}
          >
            Members <span className="ml-1 text-[11px] opacity-60">{members.length}</span>
          </button>
          <button
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              tab === "invitations" ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white" : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
            onClick={() => setTab("invitations")}
          >
            Invitations <span className="ml-1 text-[11px] opacity-60">{invitations.filter(i => i.status === "pending").length}</span>
          </button>
        </div>
        <div className="flex gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:placeholder:text-slate-500"
            />
          </div>
          {hasPermission("members.invite") && (
            <button
              onClick={() => { if (!isPremium) { gate("Member Management"); return; } setShowInviteForm(true); setInviteError(""); setInviteSuccess(""); }}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <UserPlus size={16} />
              Invite Member
            </button>
          )}
        </div>
      </div>

      {/* Status messages */}
      {inviteSuccess && (
        <div className="mb-4 rounded-lg bg-green-50 border border-green-200 dark:bg-green-900/30 dark:border-green-800 p-3 text-sm text-green-800 dark:text-green-200 flex items-center gap-2">
          <CheckCircle size={16} /> {inviteSuccess}
        </div>
      )}
      {inviteError && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 dark:bg-red-900/30 dark:border-red-800 p-3 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <XCircle size={16} /> {inviteError}
        </div>
      )}

      {/* Invite Modal */}
      {showInviteForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800">
            <h3 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">Invite a New Member</h3>
            <form onSubmit={handleInvite} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">Email *</label>
                <input
                  type="email"
                  required
                  value={inviteData.email}
                  onChange={(e) => setInviteData({ ...inviteData, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                  placeholder="user@example.com"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">Name</label>
                <input
                  type="text"
                  value={inviteData.name}
                  onChange={(e) => setInviteData({ ...inviteData, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                  placeholder="John Doe"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">Role *</label>
                <select
                  required
                  value={inviteData.role_id}
                  onChange={(e) => setInviteData({ ...inviteData, role_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                >
                  <option value="">Select a role...</option>
                  {assignableRoles.map((r) => (
                    <option key={r.id} value={r.id}>{r.display_name}</option>
                  ))}
                </select>
              </div>
              {inviteError && (
                <p className="text-sm text-red-600">{inviteError}</p>
              )}
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowInviteForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Mail size={16} />
                  {inviting ? "Sending..." : "Send Invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Members Tab */}
      {tab === "members" && (
        <SectionCard title="Organization Members">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="pb-3 font-medium">User</th>
                  <th className="pb-3 font-medium">Email</th>
                  <th className="pb-3 font-medium">Role</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Joined</th>
                  {hasPermission("members.update_role") && (
                    <th className="pb-3 font-medium">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {filteredMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                    <td className="py-3 font-medium text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2">
                        <UserAvatar src={m.profile_picture_url} name={m.username} size="sm" />
                        {m.username}
                      </div>
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{m.email}</td>
                    <td className="py-3">
                      {changingRole === m.id && m.role_name !== "org_admin" ? (
                        <select
                          value=""
                          onChange={(e) => handleRoleChange(m.id, e.target.value)}
                          onBlur={() => setChangingRole(null)}
                          autoFocus
                          className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                        >
                          <option value="">Select role...</option>
                          {assignableRoles.map((r) => (
                            <option key={r.id} value={r.id}>{r.display_name}</option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            m.role_name === "org_admin"
                              ? "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                              : "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 cursor-pointer"
                          }`}
                          onClick={() => m.role_name !== "org_admin" && hasPermission("members.update_role") && setChangingRole(m.id)}
                        >
                          <Shield size={12} />
                          {m.role_display_name}
                        </span>
                      )}
                    </td>
                    <td className="py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        m.is_active_member ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                      }`}>
                        {m.is_active_member ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="py-3 text-slate-500 text-xs dark:text-slate-400">
                      {new Date(m.date_joined).toLocaleDateString()}
                    </td>
                    {hasPermission("members.update_role") && (
                      <td className="py-3">
                        {m.role_name === "org_admin" ? (
                          <div className="flex gap-1 items-center">
                            <button
                              onClick={() => openDetail(m.id)}
                              className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 dark:hover:text-blue-400"
                              title="View details"
                            >
                              <Eye size={14} />
                            </button>
                            <span className="text-xs text-slate-400 italic">Protected</span>
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <button
                              onClick={() => openDetail(m.id)}
                              className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 dark:hover:text-blue-400"
                              title="View details"
                            >
                              <Eye size={14} />
                            </button>
                            {m.is_active_member ? (
                              <button
                                onClick={() => handleDeactivate(m.id)}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400"
                                title="Deactivate member"
                              >
                                <UserMinus size={14} />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleActivate(m.id)}
                                className="rounded p-1 text-slate-400 hover:bg-green-50 hover:text-green-600 dark:hover:bg-green-900/30 dark:hover:text-green-400"
                                title="Reactivate member"
                              >
                                <CheckCircle size={14} />
                              </button>
                            )}
                            <button
                              onClick={() => handleRemove(m.id)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400"
                              title="Remove member permanently"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {filteredMembers.length === 0 && (
                  <tr>
                    <td colSpan="6" className="py-8 text-center text-slate-400">
                      No members found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* Invitations Tab */}
      {tab === "invitations" && (
        <SectionCard title="Invitations">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="pb-3 font-medium">Email</th>
                  <th className="pb-3 font-medium">Name</th>
                  <th className="pb-3 font-medium">Role</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Invited By</th>
                  <th className="pb-3 font-medium">Sent</th>
                  {hasPermission("members.invite") && (
                    <th className="pb-3 font-medium">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {filteredInvitations.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                    <td className="py-3 font-medium text-slate-900 dark:text-white">{inv.email}</td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{inv.name || "—"}</td>
                    <td className="py-3">
                      <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                        {inv.role_name}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[inv.status]}`}>
                        {inv.status === "pending" && <Clock size={12} />}
                        {inv.status === "accepted" && <CheckCircle size={12} />}
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 text-slate-500 dark:text-slate-400">{inv.invited_by_username}</td>
                    <td className="py-3 text-slate-500 text-xs dark:text-slate-400">
                      {new Date(inv.created_at).toLocaleDateString()}
                    </td>
                    {hasPermission("members.invite") && (
                      <td className="py-3">
                        {inv.status === "pending" && (
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleResend(inv.id)}
                              className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 dark:hover:text-blue-400"
                              title="Resend"
                            >
                              <RefreshCw size={14} />
                            </button>
                            <button
                              onClick={() => handleRevoke(inv.id)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400"
                              title="Revoke"
                            >
                              <XCircle size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {filteredInvitations.length === 0 && (
                  <tr>
                    <td colSpan="7" className="py-8 text-center text-slate-400">
                      No invitations found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* Confirm modal (replaces raw browser confirm dialogs) */}
      <ConfirmModal
        open={confirmModal.open}
        onClose={closeConfirm}
        onConfirm={confirmModal.onConfirm}
        title={confirmModal.title}
        body={confirmModal.body}
        confirmText={confirmModal.confirmText}
      />

      {/* Member detail drawer */}
      {(detailMember || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4" onClick={() => { setDetailMember(null); setDetailLoading(false); }}>
          <div
            className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {detailLoading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <Loader2 size={28} className="animate-spin text-blue-500" />
                <p className="text-sm text-slate-400">Loading member…</p>
              </div>
            ) : detailMember ? (
              <>
                {/* Close button */}
                <button onClick={() => { setDetailMember(null); setDetailLoading(false); }} className="absolute top-4 right-4 z-10 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300 transition">
                  <X size={18} />
                </button>

                {/* Profile header */}
                <div className="flex items-center gap-4 px-6 pt-6 pb-4">
                  <div className="shrink-0">
                    <UserAvatar src={detailMember.profile_picture_url} name={detailMember.username} size="lg" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate">{detailMember.username}</h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        detailMember.role_name === "org_admin"
                          ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300"
                          : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                      }`}>
                        <Shield size={11} /> {detailMember.role_display_name}
                      </span>
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        detailMember.is_active_member
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                          : "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                      }`}>
                        {detailMember.is_active_member ? "Active" : "Deactivated"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 dark:border-slate-700" />

                {/* Two-column info grid */}
                <div className="px-6 py-5 grid grid-cols-2 gap-x-6 gap-y-4">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">Email</p>
                    <p className="text-sm text-slate-800 dark:text-slate-100 break-all">{detailMember.email}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">Username</p>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{detailMember.username}</p>
                  </div>
                  {[detailMember.first_name, detailMember.last_name].filter(Boolean).join(" ") && (
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">Full Name</p>
                      <p className="text-sm text-slate-800 dark:text-slate-100">{[detailMember.first_name, detailMember.last_name].filter(Boolean).join(" ")}</p>
                    </div>
                  )}
                  {detailMember.phone && (
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">Phone</p>
                      <p className="text-sm text-slate-800 dark:text-slate-100">{detailMember.phone}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">Joined</p>
                    <p className="text-sm text-slate-700 dark:text-slate-200">{formatDate(detailMember.date_joined)}</p>
                  </div>
                </div>

                {/* Team Assignments section (team_manager only) */}
                {detailMember.role_name === "team_manager" && (
                  <>
                    <div className="border-t border-slate-100 dark:border-slate-700" />
                    <div className="px-6 py-5">
                      <h4 className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3">Assigned Teams</h4>
                      <div className="space-y-2">
                        {assignmentsLoading ? (
                          <div className="flex justify-center py-3">
                            <Loader2 size={16} className="animate-spin text-blue-500" />
                          </div>
                        ) : (
                          <>
                            {memberAssignments.length === 0 && (
                              <p className="text-xs text-slate-400 dark:text-slate-500 italic">No teams assigned yet.</p>
                            )}
                            {memberAssignments.map((a) => (
                              <div key={a.id} className="flex items-center justify-between rounded-lg bg-teal-50 px-3 py-2 dark:bg-teal-900/20">
                                <span className="text-sm font-medium text-teal-800 dark:text-teal-200">{a.team_name}</span>
                                {hasPermission("members.update_role") && (
                                  <button
                                    onClick={() => handleUnassignTeam(a.id, detailMember.id)}
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                                    title="Remove assignment"
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </div>
                            ))}
                            {hasPermission("members.update_role") && (
                              <div className="flex items-center gap-2 pt-1">
                                <select
                                  value={assigningTeam}
                                  onChange={(e) => setAssigningTeam(e.target.value)}
                                  className="flex-1 rounded border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                                >
                                  <option value="">Select team...</option>
                                  {allTeams
                                    .filter((t) => !memberAssignments.some((a) => a.team === t.id))
                                    .map((t) => (
                                      <option key={t.id} value={t.id}>{t.name}</option>
                                    ))}
                                </select>
                                <button
                                  onClick={() => handleAssignTeam(detailMember.id)}
                                  disabled={!assigningTeam}
                                  className="rounded bg-teal-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-40"
                                >
                                  Assign
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {/* Match Assignments section (analyst and referee) */}
                {(detailMember.role_name === "analyst" || detailMember.role_name === "referee") && (
                  <>
                    <div className="border-t border-slate-100 dark:border-slate-700" />
                    <div className="px-6 py-5">
                      <h4 className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3">Assigned Matches</h4>
                      <div className="space-y-2">
                        {matchAssignmentsLoading ? (
                          <div className="flex justify-center py-3">
                            <Loader2 size={16} className="animate-spin text-blue-500" />
                          </div>
                        ) : (
                          <>
                            {memberMatchAssignments.length === 0 && (
                              <p className="text-xs text-slate-400 dark:text-slate-500 italic">No matches assigned yet.</p>
                            )}
                            {memberMatchAssignments.map((a) => (
                              <div key={a.id} className="flex items-center justify-between rounded-lg bg-blue-50 px-3 py-2 dark:bg-blue-900/20">
                                <span className="text-sm font-medium text-blue-800 dark:text-blue-200">{a.match_title || `Match #${a.match}`}</span>
                                {hasPermission("members.update_role") && (
                                  <button
                                    onClick={() => handleUnassignMatch(a.id)}
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                                    title="Remove assignment"
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </div>
                            ))}
                            {hasPermission("members.update_role") && (
                              <div className="flex items-center gap-2 pt-1">
                                <select
                                  value={assigningMatch}
                                  onChange={(e) => setAssigningMatch(e.target.value)}
                                  className="flex-1 rounded border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                                >
                                  <option value="">Select match...</option>
                                  {allMatches
                                    .filter((m) => !memberMatchAssignments.some((a) => a.match === m.id))
                                    .map((m) => (
                                      <option key={m.id} value={m.id}>{m.title || `Match #${m.id}`}</option>
                                    ))}
                                </select>
                                <button
                                  onClick={() => handleAssignMatch(detailMember.id)}
                                  disabled={!assigningMatch}
                                  className="rounded bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                                >
                                  Assign
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </>
            ) : null}
          </div>
        </div>
      )}
    </PageContainer>
    <SubscriptionGateModal {...gateModal} />
  </>
  );
}
