import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import useAuth from "../hooks/useAuth";
import AuthSplitLayout from "../components/auth/AuthSplitLayout";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      navigate("/dashboard");
    } catch {
      setError("Invalid username or password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout
      heading="Welcome back"
      subheading="Sign in to continue your football analysis workflow."
      footer={
        <p className="text-center text-sm text-slate-500">
          No account yet?{" "}
          <Link to="/register" className="font-semibold text-blue-600 hover:text-blue-700">
            Create one
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <div>
          <label className="app-label">Username</label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            className="app-input"
            placeholder="Enter your username"
          />
        </div>

        <div>
          <label className="app-label">Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="app-input"
            placeholder="Enter your password"
          />
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          <LockKeyhole size={16} />
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
