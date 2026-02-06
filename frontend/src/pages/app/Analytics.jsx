import { useEffect, useMemo, useState } from "react";
import { getDashboard } from "../../api/dashboard";
import { listMatches } from "../../api/matches";

export default function Analytics() {
  const [dash, setDash] = useState(null);
  const [matches, setMatches] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    Promise.all([getDashboard(), listMatches()])
      .then(([d, m]) => {
        setDash(d);
        setMatches(m);
      })
      .catch(() => setErr("Failed to load analytics"));
  }, []);

  const statusCounts = useMemo(() => {
    const c = { SCHEDULED: 0, UPLOADED: 0, PROCESSING: 0, COMPLETED: 0 };
    matches.forEach((m) => {
      c[m.status] = (c[m.status] || 0) + 1;
    });
    return c;
  }, [matches]);

  if (err) return <div className="rounded-lg border bg-white p-6">{err}</div>;
  if (!dash) return <div>Loading analytics...</div>;

  return (
    <div className="space-y-6">
      <div className="text-xl font-medium">Analytics</div>

      <div className="grid grid-cols-3 gap-6">
        <Card title="Teams" value={dash.total_teams ?? dash.my_teams ?? "-"} />
        <Card title="Players" value={dash.total_players ?? dash.my_players ?? "-"} />
        <Card title="Matches" value={dash.total_matches ?? dash.my_matches ?? "-"} />
      </div>

      <div className="rounded-lg border bg-white p-6 space-y-4">
        <div className="text-base font-medium">Match Status Breakdown</div>

        <div className="grid grid-cols-4 gap-4">
          <Mini title="Scheduled" value={statusCounts.SCHEDULED || 0} />
          <Mini title="Uploaded" value={statusCounts.UPLOADED || 0} />
          <Mini title="Processing" value={statusCounts.PROCESSING || 0} />
          <Mini title="Completed" value={statusCounts.COMPLETED || 0} />
        </div>

        <div className="text-xs text-gray-500">
          (AI analytics will be added later; this is system-level analytics.)
        </div>
      </div>
    </div>
  );
}

function Card({ title, value }) {
  return (
    <div className="rounded-lg border bg-white p-5">
      <div className="text-sm text-gray-600">{title}</div>
      <div className="mt-2 text-3xl font-semibold">{value}</div>
    </div>
  );
}

function Mini({ title, value }) {
  return (
    <div className="rounded-lg border bg-gray-50 p-4">
      <div className="text-sm text-gray-600">{title}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
