import { useEffect, useState } from "react";
import { listTeams, createTeam } from "../../api/teams";
import { listPlayers, createPlayer } from "../../api/players";

export default function Teams() {
  const [teams, setTeams] = useState([]);
  const [selected, setSelected] = useState(null);

  const [players, setPlayers] = useState([]);
  const [teamName, setTeamName] = useState("");

  const [pForm, setPForm] = useState({ name: "", jersey_number: "", position: "" });

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function loadTeams() {
    const data = await listTeams();
    setTeams(data);
    if (!selected && data.length) setSelected(data[0]);
  }

  async function loadPlayers(teamId) {
    const data = await listPlayers(teamId);
    setPlayers(data);
  }

  useEffect(() => {
    loadTeams().catch(() => setErr("Failed to load teams"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selected?.id) {
      loadPlayers(selected.id).catch(() => setErr("Failed to load players"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  async function onCreateTeam() {
    setErr(""); setMsg("");
    if (!teamName.trim()) return setErr("Team name required");
    try {
      const created = await createTeam({ name: teamName.trim() });
      setMsg(`Team created: ${created.name}`);
      setTeamName("");
      await loadTeams();
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to create team");
    }
  }

  async function onAddPlayer() {
    setErr(""); setMsg("");
    if (!selected) return setErr("Select a team first");
    if (!pForm.name.trim() || !pForm.jersey_number) return setErr("Player name and jersey required");

    try {
      const payload = {
        name: pForm.name.trim(),
        jersey_number: Number(pForm.jersey_number),
        position: pForm.position.trim(),
      };
      const created = await createPlayer(selected.id, payload);
      setMsg(`Player added: ${created.name}`);
      setPForm({ name: "", jersey_number: "", position: "" });
      await loadPlayers(selected.id);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to add player");
    }
  }

  return (
    <div className="space-y-6">
      <div className="text-xl font-medium">Team Management</div>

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

      <div className="grid grid-cols-12 gap-6">
        {/* Teams column */}
        <section className="col-span-4 rounded-lg border bg-white p-5 space-y-4">
          <div className="text-base font-medium">Teams</div>

          <div className="flex gap-2">
            <input
              className="h-10 flex-1 rounded-md border px-3 text-sm"
              placeholder="New team name"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
            <button
              onClick={onCreateTeam}
              className="h-10 rounded-md bg-[#FF6A2B] px-4 text-sm text-white"
            >
              Add
            </button>
          </div>

          <div className="rounded-lg border overflow-hidden">
            {teams.map((t) => {
              const active = selected?.id === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelected(t)}
                  className={[
                    "w-full text-left px-4 py-3 text-sm border-b last:border-b-0",
                    active ? "bg-[#0A4C8A] text-white" : "hover:bg-gray-50",
                  ].join(" ")}
                >
                  {t.name}
                </button>
              );
            })}
            {teams.length === 0 && (
              <div className="px-4 py-6 text-sm text-gray-600">No teams yet.</div>
            )}
          </div>
        </section>

        {/* Players column */}
        <section className="col-span-8 rounded-lg border bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-base font-medium">
              Players {selected ? `— ${selected.name}` : ""}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <input
              className="h-10 rounded-md border px-3 text-sm"
              placeholder="Player name"
              value={pForm.name}
              onChange={(e) => setPForm((p) => ({ ...p, name: e.target.value }))}
            />
            <input
              className="h-10 rounded-md border px-3 text-sm"
              placeholder="Jersey #"
              type="number"
              value={pForm.jersey_number}
              onChange={(e) => setPForm((p) => ({ ...p, jersey_number: e.target.value }))}
            />
            <input
              className="h-10 rounded-md border px-3 text-sm"
              placeholder="Position (optional)"
              value={pForm.position}
              onChange={(e) => setPForm((p) => ({ ...p, position: e.target.value }))}
            />

            <button
              onClick={onAddPlayer}
              className="h-10 rounded-md bg-[#0A4C8A] px-4 text-sm text-white col-span-3"
            >
              Add Player
            </button>
          </div>

          <div className="rounded-lg border overflow-hidden">
            <div className="grid grid-cols-3 bg-gray-50 px-4 py-2 text-xs font-medium">
              <div>Name</div>
              <div>Jersey</div>
              <div>Position</div>
            </div>

            {players.map((p) => (
              <div key={p.id} className="grid grid-cols-3 px-4 py-3 text-sm border-t">
                <div className="font-medium">{p.name}</div>
                <div className="text-gray-600">{p.jersey_number}</div>
                <div className="text-gray-600">{p.position || "-"}</div>
              </div>
            ))}

            {players.length === 0 && (
              <div className="px-4 py-6 text-sm text-gray-600">No players yet.</div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
