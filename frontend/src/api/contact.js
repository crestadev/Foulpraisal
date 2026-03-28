import http from "./http";
import axios from "axios";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

/**
 * Fetch contact info (public/authenticated).
 * Uses a raw axios call since the user may not be authenticated.
 * If a JWT token exists, it's sent for richer context.
 */
export const getContactInfo = () => {
  const token = localStorage.getItem("access_token");
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return axios.get(`${BASE}/contact/info/`, { headers });
};

/** Submit a contact/support request (public or authenticated). */
export const submitContactRequest = (data) => {
  const token = localStorage.getItem("access_token");
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return axios.post(`${BASE}/contact/submit/`, data, { headers });
};

/** List current user's own contact requests. */
export const getMyContactRequests = (params) => http.get("/contact/my-requests/", { params });

/** List org-targeted requests (org admin only). */
export const getOrgContactRequests = (params) => http.get("/contact/org-requests/", { params });

/** Update status of an org-targeted request. */
export const updateOrgContactRequestStatus = (pk, status) =>
  http.patch(`/contact/org-requests/${pk}/status/`, { status });

/** List product support requests (system owner only). */
export const getOwnerContactRequests = (params) => http.get("/contact/owner-requests/", { params });

/** List ALL contact requests (system owner only). */
export const getOwnerAllContactRequests = (params) => http.get("/contact/owner-all/", { params });

/** Update status of any contact request (system owner only). */
export const updateOwnerContactRequestStatus = (pk, status) =>
  http.patch(`/contact/owner-requests/${pk}/status/`, { status });

/** Get a single request with its reply thread. */
export const getContactRequestDetail = (pk) => http.get(`/contact/requests/${pk}/`);

/** Post a reply to a contact request. */
export const replyToContactRequest = (pk, message) =>
  http.post(`/contact/requests/${pk}/reply/`, { message });

/** Delete a contact request and all its replies. */
export const deleteContactRequest = (pk) =>
  http.delete(`/contact/requests/${pk}/delete/`);
