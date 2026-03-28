import { useState } from "react";
import { useLocation, Link } from "react-router-dom";
import { LockKeyhole, CheckCircle2 } from "lucide-react";
import { resetPassword } from "../api/auth";
import AuthSplitLayout from "../components/auth/AuthSplitLayout";

export default function ResetPassword() {
  const location = useLocation();
  const resetToken = location.state?.resetToken || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  // Guard: if no resetToken from verified state, block access
  if (!resetToken && !success) {
    return (
      <AuthSplitLayout
        heading="Verification required"
        subheading="You must verify your identity before setting a new password."
        footer={
          <p className="text-center text-sm text-slate-500 dark:text-slate-400">
            <Link
              to="/forgot-password"
              className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Start password reset
            </Link>
          </p>
        }
      >
        <div className="flex flex-col items-center gap-3 py-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Please request a verification code and verify it first.
          </p>
        </div>
      </AuthSplitLayout>
    );
  }

  if (success) {
    return (
      <AuthSplitLayout
        heading="Password updated"
        subheading="Your password has been reset successfully."
        footer={
          <p className="text-center text-sm text-slate-500 dark:text-slate-400">
            <Link
              to="/login"
              className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Go to sign in
            </Link>
          </p>
        }
      >
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40">
            <CheckCircle2 className="h-7 w-7 text-green-600 dark:text-green-400" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            You can now sign in with your new password.
          </p>
        </div>
      </AuthSplitLayout>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await resetPassword(resetToken, password, confirm);
      setSuccess(true);
    } catch (err) {
      const data = err.response?.data;
      const detail = data?.detail;
      if (typeof detail === "string") {
        setError(detail);
      } else if (Array.isArray(detail)) {
        setError(detail.join(" "));
      } else if (data && typeof data === "object") {
        setError(Object.values(data).flat().join(" "));
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout
      heading="Set a new password"
      subheading="Choose a strong password for your account."
      footer={
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          <Link
            to="/login"
            className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            {error}
          </div>
        )}

        <div>
          <label className="app-label">New password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            className="app-input"
            placeholder="At least 8 characters"
          />
        </div>

        <div>
          <label className="app-label">Confirm new password</label>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={8}
            className="app-input"
            placeholder="Re-enter your new password"
          />
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          <LockKeyhole size={16} />
          {loading ? "Resetting…" : "Reset password"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
