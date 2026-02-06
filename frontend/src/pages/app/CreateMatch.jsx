import { useEffect, useRef, useState } from "react";
import { listTeams } from "../../api/teams";
import { createMatch, uploadMatchMedia, importMatchMediaURL } from "../../api/matches";
import { useAuth } from "../../components/AuthProvider";

export default function CreateMatch() {
  const { user } = useAuth();
  const isPremium = user?.organisation?.subscription_plan === "PREMIUM";

  const [teams, setTeams] = useState([]);
  const [form, setForm] = useState({
    home_team: "",
    away_team: "",
    competition: "",
    match_date: "",
    venue: "",
  });

  const [createdMatch, setCreatedMatch] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    listTeams()
      .then(setTeams)
      .catch(() => setErr("Failed to load teams"));
  }, []);

  function setField(name, value) {
    setForm((p) => ({ ...p, [name]: value }));
  }

  async function onCreate() {
    setErr("");
    setMsg("");

    if (!form.home_team || !form.away_team || !form.match_date || !form.venue) {
      setErr("Home team, away team, date/time and venue are required.");
      return;
    }
    if (form.home_team === form.away_team) {
      setErr("Home and Away team cannot be the same.");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        home_team: Number(form.home_team),
        away_team: Number(form.away_team),
        venue: form.venue,
        match_date: new Date(form.match_date).toISOString(),
        status: "SCHEDULED",
      };
      const data = await createMatch(payload);
      setCreatedMatch(data);
      setMsg(`Match created (ID: ${data.id}). You can now upload video.`);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to create match");
    } finally {
      setLoading(false);
    }
  }

  function clickUpload() {
    if (!createdMatch) {
      setErr("Create the match first, then upload video.");
      return;
    }
    fileRef.current?.click();
  }

  async function onPickFile(e) {
    const file = e.target.files?.[0];
    if (!file || !createdMatch) return;

    setErr("");
    setMsg("Uploading...");
    try {
      const res = await uploadMatchMedia(createdMatch.id, file);
      setMsg(`Uploaded: ${res.original_name}`);
    } catch (err) {
      setErr(err?.response?.data?.detail || "Upload failed");
      setMsg("");
    } finally {
      e.target.value = "";
    }
  }

  async function onImportURL() {
    if (!createdMatch) {
      setErr("Create the match first, then import URL.");
      return;
    }
    const url = prompt("Paste video URL:");
    if (!url) return;

    setErr("");
    setMsg("Importing URL...");
    try {
      const res = await importMatchMediaURL(createdMatch.id, url);
      setMsg(`Imported URL: ${res.original_name || "video"}`);
    } catch (e) {
      setErr(e?.response?.data?.detail || "Import failed");
      setMsg("");
    }
  }

  return (
    <div className="space-y-8">
      <div className="text-xl font-medium">Create Match</div>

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

      {/* Match Information */}
      <section className="rounded-lg border bg-white p-6">
        <div className="text-base font-medium mb-4">Match Information</div>

        <div className="grid grid-cols-3 gap-6">
          <Select
            label="Home Team"
            value={form.home_team}
            onChange={(v) => setField("home_team", v)}
            options={teams}
          />
          <Select
            label="Away Team"
            value={form.away_team}
            onChange={(v) => setField("away_team", v)}
            options={teams}
          />
          <Field
            label="Competition"
            value={form.competition}
            onChange={(v) => setField("competition", v)}
          />

          <Field
            label="Match Date & Time"
            type="datetime-local"
            value={form.match_date}
            onChange={(v) => setField("match_date", v)}
          />
          <Field
            className="col-span-2"
            label="Venue"
            value={form.venue}
            onChange={(v) => setField("venue", v)}
          />
        </div>
      </section>

      {/* Squad Selection (UI placeholder for now) */}
      <section className="rounded-lg border bg-white p-6">
        <div className="text-base font-medium mb-4">Squad Selection</div>

        <div className="grid grid-cols-2 gap-6">
          <SquadCard title="Home Squad Selected" sub="(coming next step)" />
          <SquadCard title="Away Squad Selected" sub="(coming next step)" />
        </div>
      </section>

      {/* Analysis Mode */}
      <section className="space-y-3">
        <div className="text-base font-medium">Analysis Mode</div>

        <div className="grid grid-cols-3 gap-6">
          <div className="space-y-2">
            <button
              onClick={clickUpload}
              className="h-11 w-full rounded-md bg-[#0A4C8A] text-white text-sm"
            >
              Upload Video
            </button>

            <button
              onClick={onImportURL}
              className="h-10 w-full rounded-md border bg-white text-sm"
            >
              Import via URL
            </button>

            <input
              ref={fileRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={onPickFile}
            />
          </div>

          <button
            className={[
              "h-11 rounded-md text-sm",
              isPremium
                ? "bg-[#0A4C8A] text-white"
                : "bg-gray-200 text-gray-500 cursor-not-allowed",
            ].join(" ")}
            disabled={!isPremium}
            title={isPremium ? "Live enabled" : "Premium feature"}
          >
            Live Camera {isPremium ? "" : "(Premium)"}
          </button>

          <button
            disabled={loading}
            onClick={onCreate}
            className="h-11 rounded-md bg-[#FF6A2B] text-white text-sm disabled:opacity-50"
          >
            {loading ? "Creating..." : "Create Match Start"}
          </button>
        </div>

        {createdMatch && (
          <div className="text-xs text-gray-600">
            Created Match ID: <span className="font-semibold">{createdMatch.id}</span> • Status:{" "}
            <span className="font-semibold">{createdMatch.status}</span>
          </div>
        )}
      </section>
    </div>
  );
}

function Field({ label, value, onChange, type = "text", className = "" }) {
  return (
    <div className={className}>
      <div className="text-sm mb-2">{label}</div>
      <input
        type={type}
        className="w-full h-10 rounded-md border px-3"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function Select({ label, value, onChange, options }) {
  return (
    <div>
      <div className="text-sm mb-2">{label}</div>
      <select
        className="w-full h-10 rounded-md border px-3 bg-white"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Select</option>
        {options.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function SquadCard({ title, sub }) {
  return (
    <div className="rounded-lg border bg-gray-50 p-4 h-28">
      <div className="text-sm font-medium">{title}</div>
      <div className="text-xs text-gray-500 mt-2">{sub}</div>
    </div>
  );
}
