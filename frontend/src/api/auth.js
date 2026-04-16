import http from "./http";

export const login = (identifier, password) =>
  http.post("/auth/login/", { username: identifier, password });

export const register = (data) => http.post("/auth/register/", data);

export const getMe = () => http.get("/auth/me/");

export const updateProfile = (data) => http.patch("/auth/me/", data);

export const uploadProfilePicture = (file) => {
  const fd = new FormData();
  fd.append("profile_picture", file);
  return http.post("/auth/me/profile-picture/", fd, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const removeProfilePicture = () => http.delete("/auth/me/profile-picture/");

export const changePassword = (data) => http.post("/auth/change-password/", data);

// Email change verification flow
export const requestEmailChange = (new_email) =>
  http.post("/auth/email-change/", { new_email });

export const verifyEmailChange = (code) =>
  http.post("/auth/email-change/verify/", { code });

export const resendEmailChangeCode = () =>
  http.post("/auth/email-change/resend/");

export const cancelEmailChange = () =>
  http.delete("/auth/email-change/cancel/");

// Password reset flow
export const forgotPassword = (email) =>
  http.post("/auth/forgot-password/", { email });

export const verifyResetCode = (email, code) =>
  http.post("/auth/reset-password/verify-code/", { email, code });

export const resendResetCode = (email) =>
  http.post("/auth/reset-password/resend/", { email });

export const resetPassword = (reset_token, new_password, new_password_confirm) =>
  http.post("/auth/reset-password/confirm/", { reset_token, new_password, new_password_confirm });

// Email verification flow (registration)
export const verifyEmail = (email, code) =>
  http.post("/auth/verify-email/", { email, code });

export const resendVerificationCode = (email) =>
  http.post("/auth/verify-email/resend/", { email });
