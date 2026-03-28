import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, ArrowLeft, CheckCircle2 } from "lucide-react";
import { forgotPassword } from "../api/auth";
import AuthSplitLayout from "../components/auth/AuthSplitLayout";

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await forgotPassword(email);
      setSubmitted(true);
    } catch {
      setError("Something went wrong. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const handleContinue = () => {
    navigate("/verify-reset-code", { state: { email } });
  };

  return (
    <AuthSplitLayout
      heading="Reset your password"
      subheading="Enter the email address linked to your account and we'll send you a verification code."
      footer={
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          <Link
            to="/login"
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            <ArrowLeft size={14} />
            Back to sign in
          </Link>
        </p>
      }
    >
      {submitted ? (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40">
            <CheckCircle2 className="h-7 w-7 text-green-600 dark:text-green-400" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Check your inbox
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              If an account exists for <span className="font-medium text-slate-700 dark:text-slate-300">{email}</span>,
              you'll receive a verification code shortly.
            </p>
          </div>
          <button onClick={handleContinue} className="btn-primary w-full mt-2">
            Enter verification code
          </button>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Didn't get it? Check your spam folder or try again in a few minutes.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="app-label">Email address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="app-input"
              placeholder="you@example.com"
            />
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full">
            <Mail size={16} />
            {loading ? "Sending…" : "Send verification code"}
          </button>
        </form>
      )}
    </AuthSplitLayout>
  );
}
