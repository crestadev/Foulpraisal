import { useState, useEffect } from "react";
import { getCalibration } from "../../api/analysis";
import { Crosshair, AlertTriangle, CheckCircle, Loader2 } from "lucide-react";
import { SectionCard } from "../ui";

export default function CalibrationTab({ matchId, onCalibrationSaved, readOnly = false }) {
  const [calData, setCalData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getCalibration(matchId)
      .then(({ data }) => {
        // Backend returns an empty default payload when no calibration exists.
        // Treat it as "no calibration" if image_points is empty.
        const hasPoints = data.image_points && data.image_points.length > 0;
        setCalData(hasPoints ? data : null);
      })
      .catch(() => setCalData(null))
      .finally(() => setLoading(false));
  }, [matchId]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 size={24} className="animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Calibration status overview */}
      {calData ? (
        <CalibrationSummary cal={calData} />
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800 p-6 text-center shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700">
          <Crosshair size={28} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">No calibration set up yet</p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            Use the calibration tool below to map video coordinates to real pitch positions.
          </p>
        </div>
      )}

      {/* Link to full calibration page */}
      {!readOnly && (
      <SectionCard
        title="Pitch Calibration Tool"
        subtitle="Click points on the video frame and match them to pitch landmarks"
      >
        <div className="text-center py-4">
          <a
            href={`/app/matches/${matchId}/calibrate`}
            className="btn-primary"
            onClick={(e) => {
              e.preventDefault();
              window.location.href = `/app/matches/${matchId}/calibrate`;
            }}
          >
            <Crosshair size={16} />
            {calData ? "Edit Calibration" : "Start Calibration"}
          </a>
          <p className="mt-2 text-xs text-slate-400">
            Opens the interactive calibration workspace
          </p>
        </div>
      </SectionCard>
      )}
    </div>
  );
}

function CalibrationSummary({ cal }) {
  const q = cal.quality || "unknown";
  const qColors = {
    excellent: "border-green-200 dark:border-green-800/50 bg-green-50 dark:bg-green-900/20",
    good: "border-green-200 dark:border-green-800/50 bg-green-50 dark:bg-green-900/20",
    weak: "border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20",
    invalid: "border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20",
  };
  const qBadge = {
    excellent: "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300",
    good: "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300",
    weak: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300",
    invalid: "bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300",
  };

  const pointCount = cal.image_points?.length || 0;
  const warnings = cal.quality_details?.warnings || [];

  return (
    <div className={`rounded-xl border p-5 shadow-sm transition hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 ${qColors[q] || "border-slate-200 dark:border-slate-600/60 bg-white dark:bg-slate-800"}`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          {q === "excellent" || q === "good" ? (
            <CheckCircle size={18} className="text-green-600" />
          ) : q === "weak" ? (
            <AlertTriangle size={18} className="text-amber-600" />
          ) : (
            <AlertTriangle size={18} className="text-red-600" />
          )}
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Calibration Status</h3>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${qBadge[q] || "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
          {q.charAt(0).toUpperCase() + q.slice(1)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-sm">
        <StatItem label="Points" value={pointCount} />
        <StatItem label="Avg Error" value={cal.avg_error != null ? `${cal.avg_error.toFixed(1)}m` : "N/A"} />
        <StatItem label="Max Error" value={cal.max_error != null ? `${cal.max_error.toFixed(1)}m` : "N/A"} />
        <StatItem label="Valid" value={cal.is_valid ? "Yes" : "No"} />
      </div>

      {warnings.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatItem({ label, value }) {
  return (
    <div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{value}</div>
    </div>
  );
}
