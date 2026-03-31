import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { createMatch, listAvailableMatches, attachUpload } from "../api/matches";
import { getMySubscription } from "../api/organization";
import { Upload, Film, AlertTriangle, Lock } from "lucide-react";
import Header from "../components/layout/Header";
import { PageContainer, SectionCard } from "../components/ui";
import MatchSelector from "../components/matches/MatchSelector";
import CreateMatchModal from "../components/matches/CreateMatchModal";

export default function UploadMatch() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [usageInfo, setUsageInfo] = useState(null);
  const [availableMatches, setAvailableMatches] = useState([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [selectedMatchId, setSelectedMatchId] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  useEffect(() => {
    getMySubscription()
      .then(({ data }) => setUsageInfo(data.usage_info))
      .catch(() => {});
    listAvailableMatches()
      .then(({ data }) => setAvailableMatches(data.results || data))
      .catch(() => {})
      .finally(() => setLoadingMatches(false));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a video file.");
      return;
    }
    setError("");
    setUploading(true);

    try {
      if (selectedMatchId) {
        // Attach upload to existing match
        const formData = new FormData();
        formData.append("video", file);
        if (title) formData.append("title", title);
        if (description) formData.append("description", description);
        const { data } = await attachUpload(selectedMatchId, formData);
        navigate(`/app/matches/${data.id}`);
      } else {
        // Create new match via upload (existing flow)
        const formData = new FormData();
        formData.append("title", title);
        formData.append("description", description);
        formData.append("video", file);
        const { data } = await createMatch(formData);
        navigate(`/app/matches/${data.id}`);
      }
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === "upload_limit_reached") {
        const usage = err.response?.data?.usage;
        if (usage) setUsageInfo(usage);
      }
      setError(err.response?.data?.detail || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <Header title="Upload Match" />
      <PageContainer className="max-w-3xl">
        <SectionCard
          title="Create Match Entry"
          subtitle="Upload video footage to start the analysis workflow."
        >
          <form onSubmit={handleSubmit} className="space-y-5">
          {/* Upload limit exhausted — prominent block */}
          {usageInfo && !usageInfo.is_premium && (usageInfo.uploads_used || 0) >= (usageInfo.upload_limit || 5) && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
              <div className="flex items-start gap-3">
                <Lock size={20} className="mt-0.5 shrink-0 text-red-500" />
                <div>
                  <p className="font-semibold text-red-800 dark:text-red-200">
                    Your free {usageInfo.upload_limit || 5} uploads have been used
                  </p>
                  <p className="mt-1 text-sm text-red-700 dark:text-red-300">
                    Your uploads will reset on{" "}
                    <span className="font-medium">
                      {usageInfo.reset_date
                        ? new Date(usageInfo.reset_date).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
                        : "next month"}
                    </span>.
                    You can upload again after the reset, or upgrade to Premium for unlimited uploads.
                  </p>
                  <Link
                    to="/app/subscription"
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
                  >
                    Upgrade to Premium
                  </Link>
                </div>
              </div>
            </div>
          )}
          {/* Uploads remaining notice */}
          {usageInfo && !usageInfo.is_premium && (usageInfo.uploads_used || 0) < (usageInfo.upload_limit || 5) && (
            <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div>
                <span className="font-medium">Free plan:</span>{" "}
                {Math.max(0, (usageInfo.upload_limit || 5) - (usageInfo.uploads_used || 0))} of {usageInfo.upload_limit || 5} uploads remaining this month
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</div>
          )}

          {/* Match selector: pick existing or create inline */}
          <MatchSelector
            value={selectedMatchId}
            onChange={setSelectedMatchId}
            onCreateNew={() => setShowCreateModal(true)}
            matches={availableMatches}
            loading={loadingMatches}
            label="Attach to Match"
          />

          {!selectedMatchId && (
            <div>
              <label className="app-label">Match Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required={!selectedMatchId}
                placeholder="e.g. Team A vs Team B — Semi Final"
                className="app-input"
              />
            </div>
          )}

          {!selectedMatchId && (
            <div>
              <label className="app-label">
                Description <span className="text-slate-400">(optional)</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="app-input"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-200">Video File</label>
            <label
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed py-8 transition ${
                file
                  ? "border-blue-400 bg-blue-50 dark:border-blue-500 dark:bg-blue-900/30"
                  : "border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:hover:border-slate-500"
              }`}
            >
              {file ? (
                <>
                  <Film size={32} className="mb-2 text-blue-500" />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{file.name}</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                </>
              ) : (
                <>
                  <Upload size={32} className="mb-2 text-slate-400" />
                  <span className="text-sm text-slate-500 dark:text-slate-400">Click to select a video file</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">MP4, AVI, MOV</span>
                </>
              )}
              <input
                type="file"
                accept="video/*"
                onChange={(e) => setFile(e.target.files[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={uploading || (usageInfo && !usageInfo.is_premium && (usageInfo.uploads_used || 0) >= (usageInfo.upload_limit || 5))}
            className="btn-primary w-full"
          >
            {uploading ? (
              <>
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Uploading…
              </>
            ) : (
              <>
                <Upload size={16} />
                {selectedMatchId ? "Attach Upload" : "Upload Match"}
              </>
            )}
          </button>
          </form>
        </SectionCard>
      </PageContainer>

      <CreateMatchModal
        open={showCreateModal}
        onCreated={(match) => {
          setShowCreateModal(false);
          setAvailableMatches((prev) => [match, ...prev]);
          setSelectedMatchId(match.id);
        }}
        onCancel={() => setShowCreateModal(false)}
        defaults={{ planned_source: "upload" }}
      />
    </>
  );
}
