import { useState } from "react";
import { sendInvite } from "../../api/invites";

export default function Invites() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("MANAGER");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function onSend() {
    setErr(""); setMsg("");
    if (!email.trim()) return setErr("Email is required");

    try {
      await sendInvite({ email: email.trim(), role });
      setMsg("Invite sent (check backend console email output).");
      setEmail("");
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to send invite");
    }
  }

  return (
    <div className="space-y-6">
      <div className="text-xl font-medium">Invites</div>

      {(err || msg) && (
        <div
          className={[
            "rounded-lg border p-3 text-sm",
            err ? "border-red-300 bg-red-50" : "border-green-300 bg-green-50",
          ].join(" ")}
        >
          {err || msg}
        </div>
      )}

      <section className="rounded-lg border bg-white p-6 space-y-4 max-w-xl">
        <div className="text-base font-medium">Invite User</div>

        <div>
          <div className="text-sm mb-2">Email</div>
          <input
            className="h-10 w-full rounded-md border px-3 text-sm"
            placeholder="user@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <div className="text-sm mb-2">Role</div>
          <select
            className="h-10 w-full rounded-md border px-3 text-sm bg-white"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="MANAGER">MANAGER</option>
            <option value="COACH">COACH</option>
            <option value="REFEREE">REFEREE</option>
            <option value="ANALYST">ANALYST</option>
          </select>
        </div>

        <button
          onClick={onSend}
          className="h-10 rounded-md bg-[#FF6A2B] px-4 text-sm text-white"
        >
          Send Invite
        </button>
      </section>
    </div>
  );
}
