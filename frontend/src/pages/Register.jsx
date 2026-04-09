import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { register } from "../api/auth";
import useAuth from "../hooks/useAuth";
import AuthSplitLayout from "../components/auth/AuthSplitLayout";

export default function Register() {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({
    username: "",
    email: "",
    organization_name: "",
    password: "",
    password_confirm: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.password_confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await register(form);
      localStorage.setItem("access_token", data.access);
      localStorage.setItem("refresh_token", data.refresh);
      await refreshUser();
      navigate("/app/dashboard");
    } catch (err) {
      const data = err.response?.data;
      const msg = data
        ? Object.values(data).flat().join(" ")
        : "Registration failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout
      heading="Create account"
      subheading="Set up your workspace and start analyzing match footage."
      footer={
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
            Sign in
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
          <label className="app-label">Username</label>
          <input
            name="username"
            value={form.username}
            onChange={onChange}
            required
            className="app-input"
            placeholder="Choose a username"
          />
        </div>

        <div>
          <label className="app-label">Email</label>
          <input
            name="email"
            type="email"
            value={form.email}
            onChange={onChange}
            required
            className="app-input"
            placeholder="name@example.com"
          />
        </div>

        <div>
          <label className="app-label">Organization Name</label>
          <input
            name="organization_name"
            value={form.organization_name}
            onChange={onChange}
            required
            className="app-input"
            placeholder="Your team or club name"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="app-label">Password</label>
            <input
              name="password"
              type="password"
              value={form.password}
              onChange={onChange}
              required
              className="app-input"
              placeholder="Create password"
            />
          </div>

          <div>
            <label className="app-label">Confirm password</label>
            <input
              name="password_confirm"
              type="password"
              value={form.password_confirm}
              onChange={onChange}
              required
              className="app-input"
              placeholder="Repeat password"
            />
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary mt-2 w-full">
          <UserPlus size={16} />
          {loading ? "Creating account..." : "Create account"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
