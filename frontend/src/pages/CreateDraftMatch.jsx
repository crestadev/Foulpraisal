/**
 * CreateDraftMatch — Analyst creates a private draft match with video upload.
 * Simple flow: Basics → Upload Video → redirects to match detail for analysis.
 */
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar, Trophy, MapPin, Users, Upload, FileText,
  ChevronLeft, Check, AlertCircle, Loader2,
} from "lucide-react";
import { manualCreateMatch, attachUpload } from "../api/matches";
import { listTeams } from "../api/teams";
import { PageContainer } from "../components/ui";
import { fromDateTimeLocalValue } from "../utils/format";

export default function CreateDraftMatch() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState([]);
  const [createdMatch, setCreatedMatch] = useState(null);

  // Basics
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [title, setTitle] = useState("");
  const [competition, setCompetition] = useState("");
  const [stage, setStage] = useState("");
  const [scheduledKickoff, setScheduledKickoff] = useState("");
  const [venue, setVenue] = useState("");

  // Video
  const [videoFile, setVideoFile] = useState(null);

  useEffect(() => {
    listTeams().then(({ data }) => setTeams(data.results || data)).catch(() => {});
  }, []);

  const homeTeamObj = teams.find((t) => String(t.id) === String(homeTeam));
  const awayTeamObj = teams.find((t) => String(t.id) === String(awayTeam));
  const autoTitle = homeTeamObj && awayTeamObj
    ? `${homeTeamObj.short_name || homeTeamObj.name} vs ${awayTeamObj.short_name || awayTeamObj.name}`
    : "";
  const matchTitle = title || autoTitle;

  const handleCreate = async () => {
    setSaving(true);
    setError("");
    try {
      const payload = {
        title: matchTitle || "Draft Match",
        planned_source: "upload",
        visibility: "private",
      };
      if (homeTeam) payload.home_team = Number(homeTeam);
      if (awayTeam) payload.away_team = Number(awayTeam);
      if (scheduledKickoff) payload.scheduled_kickoff = fromDateTimeLocalValue(scheduledKickoff);
      if (competition.trim()) payload.competition = competition.trim();
      if (stage.trim()) payload.stage = stage.trim();
      if (venue.trim()) payload.venue = venue.trim();

      const { data } = await manualCreateMatch(payload);
      setCreatedMatch(data);

      // If video selected, upload it
      if (videoFile) {
        setUploading(true);
        const form = new FormData();
        form.append("video", videoFile);
        await attachUpload(data.id, form);
        setUploading(false);
      }

      navigate(`/app/matches/${data.id}`);
    } catch (err) {
      const errData = err.response?.data;
      if (errData) {
        const messages = [];
        for (const [key, val] of Object.entries(errData)) {
          const msg = Array.isArray(val) ? val.join(", ") : val;
          messages.push(`${key}: ${msg}`);
        }
        setError(messages.join(" | ") || "Failed to create draft.");
      } else {
        setError("Failed to create draft match.");
      }
    } finally {
      setSaving(false);
      setUploading(false);
    }
  };

  const canCreate = homeTeam && awayTeam && homeTeam !== awayTeam;

  return (
    <PageContainer>
      <div className="mx-auto max-w-2xl">
        <h1 className="mb-6 text-xl font-bold text-slate-800 dark:text-slate-100">Create Draft Match</h1>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Match Details</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Create a private draft match for your own analysis work.
            </p>
          </div>

          {/* Teams */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Users size={12} className="mr-1 inline" /> Home Team *
              </label>
              <select value={homeTeam} onChange={(e) => setHomeTeam(e.target.value)} className="app-input">
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={String(t.id) === String(awayTeam)}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Users size={12} className="mr-1 inline" /> Away Team *
              </label>
              <select value={awayTeam} onChange={(e) => setAwayTeam(e.target.value)} className="app-input">
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={String(t.id) === String(homeTeam)}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {matchTitle && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-2.5 dark:border-blue-800 dark:bg-blue-900/20">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Auto-generated Title</p>
              <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">{autoTitle}</p>
            </div>
          )}

          {/* Match Title */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <FileText size={12} className="mr-1 inline" /> Match Title
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={autoTitle || "e.g. India vs Nepal — Friendly"}
              className="app-input"
            />
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              Leave blank to use the auto-generated title from team names.
            </p>
          </div>

          {/* Competition & Stage */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Trophy size={12} className="mr-1 inline" /> Competition
              </label>
              <input value={competition} onChange={(e) => setCompetition(e.target.value)} placeholder="e.g. Premier League" className="app-input" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Round / Stage
              </label>
              <input value={stage} onChange={(e) => setStage(e.target.value)} placeholder="e.g. Semi Final, Week 12" className="app-input" />
            </div>
          </div>

          {/* Kickoff & Venue */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <Calendar size={12} className="mr-1 inline" /> Scheduled Kickoff
              </label>
              <input type="datetime-local" value={scheduledKickoff} onChange={(e) => setScheduledKickoff(e.target.value)} className="app-input" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                <MapPin size={12} className="mr-1 inline" /> Venue
              </label>
              <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Dasharath Stadium" className="app-input" />
            </div>
          </div>

          {/* Video Upload */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <Upload size={12} className="mr-1 inline" /> Match Video (optional — can attach later)
            </label>
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600 hover:border-blue-400 hover:bg-blue-50/50 transition dark:border-slate-600 dark:text-slate-400 dark:hover:border-blue-500 dark:hover:bg-blue-900/10">
                <Upload size={16} />
                {videoFile ? videoFile.name : "Choose video file…"}
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                />
              </label>
              {videoFile && (
                <button onClick={() => setVideoFile(null)} className="text-xs text-red-500 hover:text-red-700">Remove</button>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-600 dark:bg-slate-700/50">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Draft matches are <strong>Private</strong> by default. You can request publication to your org admin later.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition"
          >
            <ChevronLeft size={16} /> Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={!canCreate || saving || uploading}
            className="flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
          >
            {(saving || uploading) ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {uploading ? "Uploading…" : saving ? "Creating…" : "Create Draft"}
          </button>
        </div>
      </div>
    </PageContainer>
  );
}
