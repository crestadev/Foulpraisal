import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listMatches } from "../../api/matches";
import useTeamsMap from "../../hooks/useTeamsMap";

export default function Matches() {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");

  const { teamsMap } = useTeamsMap();

  useEffect(() => {
    listMatches()
      .then(setRows)
      .catch(() => setErr("Failed to load matches"));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-medium">Matches</h2>
        <Link
          to="/app/matches/create"
          className="rounded-md bg-[#FF6A2B] px-4 py-2 text-sm text-white"
        >
          Create Match
        </Link>
      </div>

      {err && (
        <div className="rounded-lg border bg-white p-4 text-sm">{err}</div>
      )}

      <div className="rounded-lg border bg-white overflow-hidden">
        <div className="grid grid-cols-5 bg-gray-50 px-4 py-3 text-sm font-medium">
          <div>ID</div>
          <div>Home</div>
          <div>Away</div>
          <div>Date</div>
          <div>Status</div>
        </div>

        {rows.map((m) => (
          <Link
            key={m.id}
            to={`/app/matches/${m.id}`}
            className="grid grid-cols-5 px-4 py-3 text-sm border-t hover:bg-gray-50"
          >
            <div>{m.id}</div>

            <div>{teamsMap[m.home_team] || `Team #${m.home_team}`}</div>

            <div>{teamsMap[m.away_team] || `Team #${m.away_team}`}</div>

            <div className="text-gray-600">
              {new Date(m.match_date).toLocaleString()}
            </div>

            <div>
              <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-medium">
                {m.status}
              </span>
            </div>
          </Link>
        ))}

        {rows.length === 0 && (
          <div className="px-4 py-6 text-sm text-gray-600">No matches yet.</div>
        )}
      </div>
    </div>
  );
}
