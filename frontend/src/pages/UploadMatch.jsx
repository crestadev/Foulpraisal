import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { createMatch } from "../api/matches";
import { Upload, Film } from "lucide-react";
import Header from "../components/layout/Header";
import { PageContainer, SectionCard } from "../components/ui";

export default function UploadMatch() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a video file.");
      return;
    }
    setError("");
    setUploading(true);

    const formData = new FormData();
    formData.append("title", title);
    formData.append("description", description);
    formData.append("video", file);

    try {
      const { data } = await createMatch(formData);
      navigate(`/matches/${data.id}`);
    } catch (err) {
      setError(err.response?.data?.detail || "Upload failed.");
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
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
          )}

          <div>
            <label className="app-label">Match Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g. Team A vs Team B — Semi Final"
              className="app-input"
            />
          </div>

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

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Video File</label>
            <label
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed py-8 transition ${
                file
                  ? "border-blue-400 bg-blue-50"
                  : "border-slate-300 bg-slate-50 hover:border-slate-400"
              }`}
            >
              {file ? (
                <>
                  <Film size={32} className="mb-2 text-blue-500" />
                  <span className="text-sm font-medium text-slate-700">{file.name}</span>
                  <span className="text-xs text-slate-400">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                </>
              ) : (
                <>
                  <Upload size={32} className="mb-2 text-slate-400" />
                  <span className="text-sm text-slate-500">Click to select a video file</span>
                  <span className="text-xs text-slate-400">MP4, AVI, MOV</span>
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
            disabled={uploading}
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
                Upload Match
              </>
            )}
          </button>
          </form>
        </SectionCard>
      </PageContainer>
    </>
  );
}
