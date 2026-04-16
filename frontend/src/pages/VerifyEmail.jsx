import { useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { MailCheck, RefreshCw, ArrowLeft } from "lucide-react";
import { verifyEmail, resendVerificationCode } from "../api/auth";
import useAuth from "../hooks/useAuth";
import AuthSplitLayout from "../components/auth/AuthSplitLayout";

export default function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const email = location.state?.email || "";

  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState("");

  // Guard: if no email in state, redirect to register
  if (!email) {
    return (
      <AuthSplitLayout
        heading="No verification in progress"
        subheading="Please register first to verify your email."
        footer={
          <p className="text-center text-sm text-slate-500 dark:text-slate-400">
            <Link
              to="/register"
              className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Go to Register
            </Link>
          </p>
        }
      >
        <div className="flex flex-col items-center gap-3 py-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            You need to register before accessing this page.
          </p>
        </div>
      </AuthSplitLayout>
    );
  }

  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    setResendMsg("");
    setLoading(true);
    try {
      const res = await verifyEmail(email, code);
      // Store tokens and redirect to dashboard
      localStorage.setItem("access_token", res.data.access);
      localStorage.setItem("refresh_token", res.data.refresh);
      await refreshUser();
      navigate("/app/dashboard", { replace: true });
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Verification failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError("");
    setResendMsg("");
    setResending(true);
    try {
      await resendVerificationCode(email);
      setResendMsg("A new verification code has been sent to your email.");
      setCode("");
    } catch {
      setError("Failed to resend code. Please try again later.");
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthSplitLayout
      heading="Verify your email"
      subheading={`Enter the 6-digit code sent to ${email}`}
      footer={
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          <Link
            to="/register"
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            <ArrowLeft size={14} />
            Back to Register
          </Link>
        </p>
      }
    >
      <form onSubmit={handleVerify} className="space-y-5">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            {error}
          </div>
        )}
        {resendMsg && (
          <div className="rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-700 dark:border-green-700 dark:bg-green-900/30 dark:text-green-300">
            {resendMsg}
          </div>
        )}

        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm text-blue-700 dark:border-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
          We sent a 6-digit verification code to <strong>{email}</strong>. Check your inbox (and spam folder).
        </div>

        <div>
          <label className="app-label">Verification code</label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            required
            className="app-input text-center text-2xl tracking-[0.3em] font-semibold"
            placeholder="000000"
            autoComplete="one-time-code"
          />
        </div>

        <button type="submit" disabled={loading || code.length !== 6} className="btn-primary w-full">
          <MailCheck size={16} />
          {loading ? "Verifying…" : "Verify email"}
        </button>

        <div className="text-center">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 disabled:opacity-50"
          >
            <RefreshCw size={14} className={resending ? "animate-spin" : ""} />
            {resending ? "Sending…" : "Resend code"}
          </button>
        </div>
      </form>
    </AuthSplitLayout>
  );
}
