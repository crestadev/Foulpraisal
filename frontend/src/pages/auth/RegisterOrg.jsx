import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { registerOrganisation } from "../../api/auth";
import { setTokens } from "../../api/token";
import { useAuth } from "../../components/AuthProvider";
import { Input, OrangeButton } from "../../components/AuthUI";

export default function RegisterOrg() {
  const nav = useNavigate();
  const { reload } = useAuth();

  const [form, setForm] = useState({
    organisation_name: "",
    username: "",
    email: "",
    password: "",
  });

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
      const data = await registerOrganisation(form);
      setTokens({ access: data.access, refresh: data.refresh });
      await reload();
      nav("/app/dashboard");
    } catch (error) {
      setErr(error?.response?.data?.detail || "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-medium">Register Organisation</h1>
        <p className="text-sm text-gray-600 mt-1">
          Create your organisation and admin account.
        </p>
      </div>

      {err && (
        <div className="rounded-md border border-red-300 bg-red-50 p-2 text-sm">
          {err}
        </div>
      )}

      <form className="space-y-3" onSubmit={onSubmit}>
        <Field label="Organisation Name">
          <Input name="organisation_name" value={form.organisation_name} onChange={onChange} />
        </Field>

        <Field label="Username">
          <Input name="username" value={form.username} onChange={onChange} />
        </Field>

        <Field label="Email">
          <Input name="email" value={form.email} onChange={onChange} />
        </Field>

        <Field label="Password">
          <Input name="password" type="password" value={form.password} onChange={onChange} />
        </Field>

        <OrangeButton type="submit" disabled={loading}>
          {loading ? "Creating..." : "Create Account"}
        </OrangeButton>
      </form>

      <div className="text-sm text-gray-600">
        Already have an account?{" "}
        <Link className="text-[#0A4C8A] font-medium" to="/login">
          Login
        </Link>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div className="space-y-1">
      <div className="text-sm">{label}</div>
      {children}
    </div>
  );
}
