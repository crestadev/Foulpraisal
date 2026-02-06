import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login } from "../../api/auth";
import { setTokens } from "../../api/token";
import { useAuth } from "../../components/AuthProvider";
import { Input, PrimaryButton } from "../../components/AuthUI";

export default function Login() {
  const nav = useNavigate();
  const { reload } = useAuth();
  const [form, setForm] = useState({ username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  function onChange(e) {
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const data = await login(form);
      setTokens({ access: data.access, refresh: data.refresh });
      await reload();
      nav("/app/dashboard");
    } catch (error) {
      setErr(error?.response?.data?.detail || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-semibold text-[#0A4C8A]">Welcome Back</h1>
        <p className="text-sm text-gray-500">Sign in to access your organisation</p>
      </div>

      {err && (
        <div className="rounded-md border border-red-300 bg-red-50 p-2 text-sm">
          {err}
        </div>
      )}

      <form className="space-y-5" onSubmit={onSubmit}>
        <div className="space-y-2">
          <div className="text-sm text-gray-700">Email or Username</div>
          <Input name="username" value={form.username} onChange={onChange} />
        </div>

        <div className="space-y-2">
          <div className="text-sm text-gray-700">Password</div>
          <Input name="password" type="password" value={form.password} onChange={onChange} />
        </div>

        <PrimaryButton loading={loading} type="submit">
          Login
        </PrimaryButton>

        <div className="text-center text-sm text-[#FF6A2B]">
          {/* you said no forgot password backend; keep as text only */}
          Forgot password?
        </div>
      </form>

      <div className="text-center text-xs text-gray-500">
        Access is provided by your organisation administrator
      </div>

      <div className="text-center text-sm text-gray-600">
        No account?{" "}
        <Link className="text-[#0A4C8A] font-medium" to="/register">
          Register organisation
        </Link>
      </div>
    </div>
  );
}
