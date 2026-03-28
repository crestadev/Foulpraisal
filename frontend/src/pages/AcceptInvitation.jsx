import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { Users, AlertCircle, CheckCircle2, Mail, RefreshCw } from "lucide-react";
import { getInvitationInfo, acceptInvitation, verifyInvitationOTP, resendInvitationOTP } from "../api/organization";
import ThemeToggle from "../components/ui/ThemeToggle";

export default function AcceptInvitation() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [step, setStep] = useState("form"); // "form" | "otp" | "success"
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ username: "", password: "", password_confirm: "" });
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [cooldown, setCooldown] = useState(0);
  const otpRefs = useRef([]);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await getInvitationInfo(token);
        setInfo(data);
      } catch (err) {
        setError(err.response?.data?.detail || "Invalid or expired invitation link.");
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  // Cooldown timer for resend
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.password_confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await acceptInvitation(token, form);
      if (data.step === "otp_required") {
        setMaskedEmail(data.masked_email || info?.email || "");
        setStep("otp");
        setCooldown(60);
      }
    } catch (err) {
      const data = err.response?.data;
      if (data) {
        if (typeof data === "string") {
          setError(data);
        } else if (data.detail) {
          setError(data.detail);
        } else if (typeof data === "object") {
          const messages = Object.entries(data).map(([field, errors]) => {
            const msgs = Array.isArray(errors) ? errors.join(" ") : String(errors);
            const labels = { username: "Username", password: "Password", password_confirm: "Confirm Password", non_field_errors: "" };
            const label = labels[field] ?? field;
            return label ? `${label}: ${msgs}` : msgs;
          });
          setError(messages.join("\n"));
        }
      } else {
        setError("Failed to accept invitation.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpChange = (index, value) => {
    if (value && !/^\d$/.test(value)) return;
    const next = [...otp];
    next[index] = value;
    setOtp(next);
    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (pasted.length === 6) {
      setOtp(pasted.split(""));
      otpRefs.current[5]?.focus();
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError("");
    const code = otp.join("");
    if (code.length < 6) {
      setError("Please enter the full 6-digit code.");
      return;
    }
    setSubmitting(true);
    try {
      await verifyInvitationOTP(token, { otp: code });
      setStep("success");
    } catch (err) {
      const data = err.response?.data;
      setError(data?.detail || "Invalid verification code.");
      setOtp(["", "", "", "", "", ""]);
      otpRefs.current[0]?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    setError("");
    try {
      await resendInvitationOTP(token);
      setCooldown(60);
      setOtp(["", "", "", "", "", ""]);
      otpRefs.current[0]?.focus();
    } catch (err) {
      const data = err.response?.data;
      setError(data?.detail || "Failed to resend code.");
    }
  };

  // --- Renders ---

  if (loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="absolute right-4 top-4"><ThemeToggle variant="overlay" /></div>
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (step === "success") {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
        <div className="absolute right-4 top-4"><ThemeToggle variant="overlay" /></div>
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-8 shadow-lg text-center">
          <CheckCircle2 size={48} className="mx-auto text-green-500" />
          <h2 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">Welcome to {info?.organization_name}!</h2>
          <p className="mt-2 text-slate-500 dark:text-slate-400">Your account has been created and verified. You can now sign in.</p>
          <Link
            to="/login"
            className="mt-6 inline-block rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white hover:bg-blue-700"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (error && !info) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
        <div className="absolute right-4 top-4"><ThemeToggle variant="overlay" /></div>
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-8 shadow-lg text-center">
          <AlertCircle size={48} className="mx-auto text-red-500" />
          <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">Invalid Invitation</h2>
          <p className="mt-2 text-slate-500 dark:text-slate-400">{error}</p>
          <Link
            to="/login"
            className="mt-6 inline-block rounded-lg bg-slate-900 px-6 py-3 text-sm font-medium text-white hover:bg-slate-800"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  // --- OTP Verification Step ---
  if (step === "otp") {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
        <div className="absolute right-4 top-4"><ThemeToggle variant="overlay" /></div>
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-8 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30">
              <Mail size={24} className="text-blue-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Verify Your Email</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">Step 2 of 2</p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
            We sent a 6-digit verification code to{" "}
            <span className="font-medium text-slate-800 dark:text-slate-100">{maskedEmail}</span>.
            Enter the code below to complete your registration.
          </p>

          {error && (
            <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600 whitespace-pre-line dark:bg-red-900/30 dark:text-red-300">{error}</div>
          )}

          <form onSubmit={handleVerifyOtp} className="mt-6">
            <div className="flex justify-center gap-2" onPaste={handleOtpPaste}>
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => (otpRefs.current[i] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  className="h-14 w-12 rounded-xl border-2 border-slate-300 text-center text-xl font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
                />
              ))}
            </div>

            <button
              type="submit"
              disabled={submitting || otp.join("").length < 6}
              className="mt-6 flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? "Verifying..." : "Verify & Create Account"}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-center gap-2 text-sm">
            <span className="text-slate-400 dark:text-slate-500">Didn't receive the code?</span>
            <button
              onClick={handleResendOtp}
              disabled={cooldown > 0}
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline disabled:text-slate-400 disabled:no-underline"
            >
              <RefreshCw size={14} />
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
          </div>

          <button
            onClick={() => { setStep("form"); setError(""); setOtp(["", "", "", "", "", ""]); }}
            className="mt-3 block w-full text-center text-xs text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
          >
            ← Back to form
          </button>
        </div>
      </div>
    );
  }

  // --- Registration Form Step ---
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
      <div className="absolute right-4 top-4"><ThemeToggle variant="overlay" /></div>
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-8 shadow-lg">
        <div className="flex items-center gap-3">
          {info?.organization_logo ? (
            <img
              src={info.organization_logo}
              alt=""
              className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-600"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-900/30">
              <Users size={24} className="text-blue-600" />
            </div>
          )}
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Join {info?.organization_name}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Invited as <span className="font-medium text-slate-700 dark:text-slate-200">{info?.role_name}</span> — Step 1 of 2
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          Hello <span className="font-medium">{info?.name}</span>, complete the form below to create your account
          and join <span className="font-medium">{info?.organization_name}</span>.
        </p>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600 whitespace-pre-line dark:bg-red-900/30 dark:text-red-300">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Email</label>
            <input
              type="email"
              value={info?.email || ""}
              disabled
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-slate-100 px-4 py-2.5 text-sm text-slate-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Username</label>
            <input
              type="text"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              required
              className="mt-1 block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
              placeholder="Choose a username"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Password</label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
              minLength={8}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
              placeholder="Min 8 characters"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Confirm Password</label>
            <input
              type="password"
              value={form.password_confirm}
              onChange={(e) => setForm({ ...form, password_confirm: e.target.value })}
              required
              className="mt-1 block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
              placeholder="Re-enter password"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? "Sending Verification..." : "Continue — Verify Email"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-400 dark:text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="text-blue-600 hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
