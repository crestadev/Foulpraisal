import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import useAuth from "../hooks/useAuth";
import AuthSplitLayout from "../components/auth/AuthSplitLayout";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const userData = await login(identifier, password);
      navigate(userData?.is_system_owner ? "/owner" : "/app/dashboard");
    } catch (err) {
      const data = err.response?.data;
      const detail = data?.detail;
      if (data?.email_unverified) {
        // Redirect to email verification page
        navigate("/verify-email", { state: { email: data.email } });
        return;
      } else if (data?.member_suspended) {
        setError("Your account has been suspended by an administrator. Contact your organization administrator for assistance.");
      } else if (data?.org_suspended) {
        setError("Your organization has been suspended. Please contact support for assistance.");
      } else {
        setError("Invalid email/username or password.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout
      heading="Welcome back"
      subheading="Sign in to continue your football analysis workflow."
      footer={
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          No account yet?{" "}
          <Link to="/register" className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
            Create one
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            {error}
          </div>
        )}

        <div>
          <label className="app-label">Email or Username</label>
          <input
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
            autoComplete="username"
            className="app-input"
            placeholder="Enter your email or username"
          />
        </div>

        <div>
          <label className="app-label">Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            className="app-input"
            placeholder="Enter your password"
          />
          <div className="mt-1.5 flex justify-end">
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          <LockKeyhole size={16} />
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
