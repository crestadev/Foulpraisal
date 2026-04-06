import http from "./http";

// ── Organization ──────────────────────────────────────────────
export const getMyOrganization = () => http.get("/organizations/me/");
export const updateMyOrganization = (data) => {
  // Use FormData when a File is present (logo upload)
  if (data instanceof FormData) {
    return http.patch("/organizations/me/update/", data, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }
  return http.patch("/organizations/me/update/", data);
};
export const getOrganizationContact = () => http.get("/organizations/contact/");

// ── Verification ──────────────────────────────────────────────
export const getVerificationStatus = () => http.get("/organizations/verification/status/");
export const submitVerification = (formData) =>
  http.post("/organizations/verification/submit/", formData);

// ── Members ───────────────────────────────────────────────────
export const listMembers = () => http.get("/auth/members/");
export const getMemberDetail = (memberId) => http.get(`/auth/members/${memberId}/`);
export const updateMemberRole = (memberId, roleId) =>
  http.patch(`/auth/members/${memberId}/role/`, { role_id: roleId });
export const deactivateMember = (memberId) =>
  http.post(`/auth/members/${memberId}/deactivate/`);
export const activateMember = (memberId) =>
  http.post(`/auth/members/${memberId}/activate/`);
export const removeMember = (memberId) =>
  http.delete(`/auth/members/${memberId}/remove/`);

// ── Invitations ───────────────────────────────────────────────
export const listInvitations = () => http.get("/invitations/");
export const createInvitation = (data) => http.post("/invitations/create/", data);
export const resendInvitation = (id) => http.post(`/invitations/${id}/resend/`);
export const revokeInvitation = (id) => http.post(`/invitations/${id}/revoke/`);
export const getInvitationInfo = (token) => http.get(`/invitations/accept/${token}/`);
export const acceptInvitation = (token, data) =>
  http.post(`/invitations/accept/${token}/confirm/`, data);
export const verifyInvitationOTP = (token, data) =>
  http.post(`/invitations/accept/${token}/verify-otp/`, data);
export const resendInvitationOTP = (token) =>
  http.post(`/invitations/accept/${token}/resend-otp/`);

// ── Roles ─────────────────────────────────────────────────────
export const listRoles = () => http.get("/roles/");

// ── Team Manager Assignments ──────────────────────────────────
export const listTeamAssignments = () => http.get("/roles/team-assignments/");
export const createTeamAssignment = (data) => http.post("/roles/team-assignments/", data);
export const deleteTeamAssignment = (id) => http.delete(`/roles/team-assignments/${id}/`);
export const getTeamAssignmentsByTeam = (teamId) => http.get(`/roles/team-assignments/by-team/${teamId}/`);
export const getMyManagedTeams = () => http.get("/roles/my-teams/");

// ── Analyst Assignments ───────────────────────────────────────
export const listAnalystAssignments = () => http.get("/roles/analyst-assignments/");
export const createAnalystAssignment = (data) => http.post("/roles/analyst-assignments/", data);
export const deleteAnalystAssignment = (id) => http.delete(`/roles/analyst-assignments/${id}/`);

// ── Referee Assignments ────────────────────────────────
export const listOfficialAssignments = () => http.get("/roles/official-assignments/");
export const createOfficialAssignment = (data) => http.post("/roles/official-assignments/", data);
export const deleteOfficialAssignment = (id) => http.delete(`/roles/official-assignments/${id}/`);

// ── My Assigned Matches ───────────────────────────────────────
export const getMyAssignedMatches = () => http.get("/roles/my-matches/");

// ── Workflow ──────────────────────────────────────────────────
export const getWorkflowStates = () => http.get("/roles/workflow/states/");
export const transitionWorkflow = (matchId, data) => http.post(`/roles/workflow/${matchId}/transition/`, data);

// ── Subscriptions ─────────────────────────────────────────────
export const listPlans = () => http.get("/subscriptions/plans/");
export const getMySubscription = () => http.get("/subscriptions/me/");
export const upgradeSubscription = (planId) =>
  http.post("/subscriptions/upgrade/", { plan_id: planId });
export const getSubscriptionHistory = (params) => http.get("/subscriptions/history/", { params });
export const cancelSubscription = () => http.post("/subscriptions/cancel/");
export const toggleAutoRenew = (autoRenew) => http.post("/subscriptions/auto-renew/", { auto_renew: autoRenew });

// ── Khalti Payment ────────────────────────────────────────────
export const initiatePayment = () => http.post("/subscriptions/pay/initiate/");
export const verifyPayment = (pidx) =>
  http.post("/subscriptions/pay/verify/", { pidx });
export const getPaymentHistory = (params) => http.get("/subscriptions/pay/history/", { params });

// ── Invoices ──────────────────────────────────────────────────
export const getInvoices = (params) => http.get("/subscriptions/invoices/", { params });
export const downloadInvoice = (id) =>
  http.get(`/subscriptions/invoices/${id}/download/`, { responseType: "blob" });

// ── Owner Portal ──────────────────────────────────────────────
export const getOwnerDashboard = () => http.get("/owner/dashboard/");
export const getOwnerAnalytics = () => http.get("/owner/analytics/");
export const listAllOrganizations = (params) => http.get("/owner/organizations/", { params });
export const getOrganizationDetail = (id) => http.get(`/owner/organizations/${id}/`);
export const orgAction = (id, action) => http.post(`/owner/organizations/${id}/${action}/`);
export const transferOwnership = (orgId, newOwnerId) =>
  http.post(`/owner/organizations/${orgId}/transfer-ownership/`, { new_owner_id: newOwnerId });
export const listAllSubscriptions = (params) => http.get("/owner/subscriptions/", { params });
export const manageSubscription = (id, data) => http.patch(`/owner/subscriptions/${id}/manage/`, data);
export const listAllUsers = (params) => http.get("/owner/users/", { params });
export const getUserDetail = (id) => http.get(`/owner/users/${id}/detail/`);
export const userAction = (id, action) => http.post(`/owner/users/${id}/${action}/`);
export const getAuditLogs = (params) => http.get("/owner/audit-logs/", { params });
export const getAuditLogFilters = () => http.get("/owner/audit-logs/filters/");
export const getEmailLogs = (params) => http.get("/owner/email-logs/", { params });

// ── Owner Billing ─────────────────────────────────────────────
export const getOwnerBilling = () => http.get("/owner/billing/");
export const getOwnerInvoices = (params) => http.get("/owner/invoices/", { params });
export const downloadOwnerInvoice = (id) =>
  http.get(`/owner/invoices/${id}/download/`, { responseType: "blob" });

// ── Owner Verification Queue ──────────────────────────────────
export const getVerificationQueue = (params) => http.get("/owner/verifications/", { params });
export const getVerificationDetail = (id) => http.get(`/owner/verifications/${id}/`);
export const verificationAction = (id, action, data) =>
  http.post(`/owner/verifications/${id}/${action}/`, data);
