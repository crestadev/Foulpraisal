import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getMatch } from "../api/matches";
import {
  getCalibration,
  saveCalibration,
  fetchCalibrationFrame,
} from "../api/analysis";
import {
  ArrowLeft,
  Loader2,
  Save,
  Trash2,
  Undo2,
  Check,
  AlertTriangle,
  Info,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";

// ─── Standard pitch landmark coordinates (metres) ─────────────────
const PITCH_WIDTH = 68;
const PITCH_LENGTH = 105;

const PITCH_LANDMARKS = [
  { label: "Top-left corner", x: 0, y: 0 },
  { label: "Top-right corner", x: PITCH_LENGTH, y: 0 },
  { label: "Bottom-left corner", x: 0, y: PITCH_WIDTH },
  { label: "Bottom-right corner", x: PITCH_LENGTH, y: PITCH_WIDTH },
  { label: "Centre spot", x: PITCH_LENGTH / 2, y: PITCH_WIDTH / 2 },
  { label: "Left penalty spot", x: 11, y: PITCH_WIDTH / 2 },
  { label: "Right penalty spot", x: PITCH_LENGTH - 11, y: PITCH_WIDTH / 2 },
  { label: "Top-left 18-yard box", x: 0, y: (PITCH_WIDTH - 40.32) / 2 },
  { label: "Top-right 18-yard box", x: PITCH_LENGTH, y: (PITCH_WIDTH - 40.32) / 2 },
  { label: "Bottom-left 18-yard box", x: 0, y: (PITCH_WIDTH + 40.32) / 2 },
  { label: "Bottom-right 18-yard box", x: PITCH_LENGTH, y: (PITCH_WIDTH + 40.32) / 2 },
  { label: "Left 18-yard line centre", x: 16.5, y: PITCH_WIDTH / 2 },
  { label: "Right 18-yard line centre", x: PITCH_LENGTH - 16.5, y: PITCH_WIDTH / 2 },
  { label: "Top centre line", x: PITCH_LENGTH / 2, y: 0 },
  { label: "Bottom centre line", x: PITCH_LENGTH / 2, y: PITCH_WIDTH },
  // 6-yard box corners
  { label: "Top-left 6-yard box", x: 0, y: (PITCH_WIDTH - 18.32) / 2 },
  { label: "Bottom-left 6-yard box", x: 0, y: (PITCH_WIDTH + 18.32) / 2 },
  { label: "Top-right 6-yard box", x: PITCH_LENGTH, y: (PITCH_WIDTH - 18.32) / 2 },
  { label: "Bottom-right 6-yard box", x: PITCH_LENGTH, y: (PITCH_WIDTH + 18.32) / 2 },
  { label: "Left 6-yard line centre", x: 5.5, y: PITCH_WIDTH / 2 },
  { label: "Right 6-yard line centre", x: PITCH_LENGTH - 5.5, y: PITCH_WIDTH / 2 },
  // 18-yard box outer corners
  { label: "Top-left PA far corner", x: 16.5, y: (PITCH_WIDTH - 40.32) / 2 },
  { label: "Bottom-left PA far corner", x: 16.5, y: (PITCH_WIDTH + 40.32) / 2 },
  { label: "Top-right PA far corner", x: PITCH_LENGTH - 16.5, y: (PITCH_WIDTH - 40.32) / 2 },
  { label: "Bottom-right PA far corner", x: PITCH_LENGTH - 16.5, y: (PITCH_WIDTH + 40.32) / 2 },
];

const QUALITY_COLORS = {
  excellent: { bg: "bg-green-50", border: "border-green-200", text: "text-green-700", badge: "bg-green-100 text-green-800" },
  good: { bg: "bg-green-50", border: "border-green-200", text: "text-green-700", badge: "bg-green-100 text-green-800" },
  weak: { bg: "bg-amber-50", border: "border-amber-200", text: "text-amber-700", badge: "bg-amber-100 text-amber-800" },
  invalid: { bg: "bg-red-50", border: "border-red-200", text: "text-red-700", badge: "bg-red-100 text-red-800" },
};

export default function PitchCalibration() {
  const { id: matchId } = useParams();
  const navigate = useNavigate();

  const [match, setMatch] = useState(null);
  const [frameUrl, setFrameUrl] = useState(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Pairs: each entry is { image: [x,y], pitch: [x,y], label: string }
  const [pairs, setPairs] = useState([]);
  const [clickMode, setClickMode] = useState("image");
  const [pendingImagePt, setPendingImagePt] = useState(null);

  // Quality assessment from backend (populated after save)
  const [quality, setQuality] = useState(null);
  // Show reprojection overlay on frame canvas
  const [showOverlay, setShowOverlay] = useState(false);
  // Show guidance panel
  const [showGuide, setShowGuide] = useState(true);

  const frameCanvasRef = useRef(null);
  const pitchCanvasRef = useRef(null);
  const frameImgRef = useRef(null);

  // ── Load match + existing calibration + frame ─────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let matchData;
      try {
        const { data: m } = await getMatch(matchId);
        if (cancelled) return;
        matchData = m;
        setMatch(m);
      } catch (err) {
        if (!cancelled) {
          const detail = err.response?.data?.detail || err.message || "Unknown error";
          setError(`Failed to load match: ${detail}`);
          setLoading(false);
        }
        return;
      }

      try {
        const { data: cal } = await getCalibration(matchId);
        if (cancelled) return;
        if (cal.image_points?.length > 0 && cal.pitch_points?.length > 0) {
          const restored = cal.image_points.map((ip, i) => ({
            image: ip,
            pitch: cal.pitch_points[i],
            label: `Point ${i + 1}`,
          }));
          setPairs(restored);
          setFrameIndex(cal.frame_index || 0);
        }
        // Restore quality assessment
        if (cal.quality) {
          setQuality({
            quality: cal.quality,
            avg_error: cal.avg_error,
            max_error: cal.max_error,
            details: cal.quality_details,
          });
        }
      } catch {
        // No calibration yet — endpoint may 404 for truly missing match
      }

      try {
        const url = await fetchCalibrationFrame(matchId, 0);
        if (cancelled) return;
        setFrameUrl(url);
      } catch (err) {
        if (!cancelled) {
          const code = err.response?.data?.code;
          const detail = err.response?.data?.detail || err.message || "Unknown error";
          const FRAME_ERRORS = {
            no_video: "No video file is attached to this match. Upload a video first.",
            video_file_missing: "The source video was not found on the server.",
            opencv_missing: "Video processing dependency is missing on the server. Contact your administrator.",
            video_open_failed: "The server could not open the video file for frame extraction.",
            frame_read_failed: "Frame extraction failed on the server.",
          };
          setError(FRAME_ERRORS[code] || `Could not extract video frame: ${detail}`);
        }
      }

      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [matchId]);

  // ── Draw frame with points + optional reprojection overlay ────────
  const drawFrame = useCallback(() => {
    const canvas = frameCanvasRef.current;
    const img = frameImgRef.current;
    if (!canvas || !img || !img.complete) return;

    const ctx = canvas.getContext("2d");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);

    const perPoint = quality?.details?.per_point;

    // Draw paired points
    pairs.forEach((p, i) => {
      const errInfo = perPoint?.[i];
      const isOutlier = errInfo && !errInfo.is_inlier;
      const color = isOutlier ? "#ef4444" : "#22c55e";
      drawCross(ctx, p.image[0], p.image[1], color, i + 1);

      // Per-point error annotation
      if (showOverlay && errInfo) {
        ctx.save();
        ctx.font = "bold 11px sans-serif";
        ctx.fillStyle = errInfo.error > 5 ? "#ef4444" : errInfo.error > 2 ? "#f59e0b" : "#22c55e";
        ctx.fillText(`${errInfo.error.toFixed(1)}m`, p.image[0] + 14, p.image[1] + 14);
        ctx.restore();
      }
    });

    // Draw reprojection overlay: show where pitch points back-project to image
    if (showOverlay && perPoint) {
      // Draw reprojected pitch targets as diamond markers
      const H = quality?.details?.homography;
      if (H) {
        // Back-project each declared pitch point to image space using H^-1
        // For overlay, we draw the expected pitch point (target) vs actual click
        // We just show the per-point error visually
        perPoint.forEach((pp, i) => {
          if (i < pairs.length) {
            const errColor = pp.error > 5 ? "rgba(239,68,68,0.7)" : pp.error > 2 ? "rgba(245,158,11,0.7)" : "rgba(34,197,94,0.5)";
            // Draw error line from image point to where it would need to be
            // (We can't easily back-project without matrix inversion in JS,
            //  so we just draw error radius circles)
            ctx.save();
            ctx.strokeStyle = errColor;
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            const errRadius = Math.min(pp.error * 15, 80); // visual scale
            ctx.beginPath();
            ctx.arc(pairs[i].image[0], pairs[i].image[1], errRadius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        });
      }
    }

    // Draw pending point
    if (pendingImagePt) {
      drawCross(ctx, pendingImagePt[0], pendingImagePt[1], "#f59e0b", "?");
    }
  }, [pairs, pendingImagePt, quality, showOverlay]);

  useEffect(() => { drawFrame(); }, [drawFrame, frameUrl]);

  // ── Draw pitch template with points ───────────────────────────────
  const drawPitch = useCallback(() => {
    const canvas = pitchCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;

    const scaleX = W / PITCH_LENGTH;
    const scaleY = H / PITCH_WIDTH;

    const px = (x) => x * scaleX;
    const py = (y) => y * scaleY;

    // Background
    ctx.fillStyle = "#166534";
    ctx.fillRect(0, 0, W, H);

    // Lines
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, W - 2, H - 2);

    // Centre line
    ctx.beginPath();
    ctx.moveTo(px(PITCH_LENGTH / 2), 0);
    ctx.lineTo(px(PITCH_LENGTH / 2), H);
    ctx.stroke();

    // Centre circle
    ctx.beginPath();
    ctx.arc(px(PITCH_LENGTH / 2), py(PITCH_WIDTH / 2), px(9.15), 0, Math.PI * 2);
    ctx.stroke();

    // Left penalty area
    const paTop = (PITCH_WIDTH - 40.32) / 2;
    ctx.strokeRect(0, py(paTop), px(16.5), py(40.32));

    // Right penalty area
    ctx.strokeRect(px(PITCH_LENGTH - 16.5), py(paTop), px(16.5), py(40.32));

    // Left goal area
    const gaTop = (PITCH_WIDTH - 18.32) / 2;
    ctx.strokeRect(0, py(gaTop), px(5.5), py(18.32));

    // Right goal area
    ctx.strokeRect(px(PITCH_LENGTH - 5.5), py(gaTop), px(5.5), py(18.32));

    // Penalty spots
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    [11, PITCH_LENGTH - 11, PITCH_LENGTH / 2].forEach((sx) => {
      ctx.beginPath();
      ctx.arc(px(sx), py(PITCH_WIDTH / 2), 3, 0, Math.PI * 2);
      ctx.fill();
    });

    // ── Draw landmark hints (always visible, brighter when in pitch-click mode) ──
    const hintAlpha = (clickMode === "pitch" && pendingImagePt) ? 0.35 : 0.12;
    ctx.fillStyle = `rgba(255,255,255,${hintAlpha})`;
    PITCH_LANDMARKS.forEach((lm) => {
      ctx.beginPath();
      ctx.arc(px(lm.x), py(lm.y), 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // ── Draw paired points on pitch ──────────────────────────────────
    const perPoint = quality?.details?.per_point;
    pairs.forEach((p, i) => {
      const errInfo = perPoint?.[i];
      const isOutlier = errInfo && !errInfo.is_inlier;
      const color = isOutlier ? "#ef4444" : "#22c55e";
      drawCross(ctx, px(p.pitch[0]), py(p.pitch[1]), color, i + 1);

      // Draw reprojected point if overlay is on
      if (showOverlay && errInfo?.reprojected) {
        const rp = errInfo.reprojected;
        ctx.save();
        ctx.strokeStyle = "#60a5fa";
        ctx.lineWidth = 1.5;
        const rpx = px(rp[0]);
        const rpy = py(rp[1]);
        // Diamond marker for reprojected position
        ctx.beginPath();
        ctx.moveTo(rpx, rpy - 5);
        ctx.lineTo(rpx + 5, rpy);
        ctx.lineTo(rpx, rpy + 5);
        ctx.lineTo(rpx - 5, rpy);
        ctx.closePath();
        ctx.stroke();
        // Line from declared to reprojected
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(px(p.pitch[0]), py(p.pitch[1]));
        ctx.lineTo(rpx, rpy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    });
  }, [pairs, clickMode, pendingImagePt, quality, showOverlay]);

  useEffect(() => { drawPitch(); }, [drawPitch, loading]);

  // ── Canvas click handlers ─────────────────────────────────────────
  const handleFrameClick = (e) => {
    if (clickMode !== "image") return;
    const canvas = frameCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    setPendingImagePt([Math.round(x), Math.round(y)]);
    setClickMode("pitch");
  };

  const handlePitchClick = (e) => {
    if (clickMode !== "pitch" || !pendingImagePt) return;
    const canvas = pitchCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const pitchX = (mx / canvas.width) * PITCH_LENGTH;
    const pitchY = (my / canvas.height) * PITCH_WIDTH;

    const scaleX = canvas.width / PITCH_LENGTH;
    const scaleY = canvas.height / PITCH_WIDTH;
    let finalX = pitchX;
    let finalY = pitchY;
    let label = `Point ${pairs.length + 1}`;
    const SNAP_DIST = 8;
    for (const lm of PITCH_LANDMARKS) {
      const dx = mx - lm.x * scaleX;
      const dy = my - lm.y * scaleY;
      if (Math.sqrt(dx * dx + dy * dy) < SNAP_DIST) {
        finalX = lm.x;
        finalY = lm.y;
        label = lm.label;
        break;
      }
    }

    setPairs((prev) => [
      ...prev,
      {
        image: pendingImagePt,
        pitch: [Math.round(finalX * 100) / 100, Math.round(finalY * 100) / 100],
        label,
      },
    ]);
    setPendingImagePt(null);
    setClickMode("image");
    // Clear stale quality on edit
    setQuality(null);
    setSuccess("");
  };

  // ── Actions ───────────────────────────────────────────────────────
  const handleUndo = () => {
    if (pendingImagePt) {
      setPendingImagePt(null);
      setClickMode("image");
    } else if (pairs.length > 0) {
      setPairs((prev) => prev.slice(0, -1));
      setQuality(null);
      setSuccess("");
    }
  };

  const handleDeletePoint = (index) => {
    setPairs((prev) => prev.filter((_, i) => i !== index));
    setQuality(null);
    setSuccess("");
  };

  const handleClearAll = () => {
    setPairs([]);
    setPendingImagePt(null);
    setClickMode("image");
    setSuccess("");
    setQuality(null);
  };

  const handleSave = async () => {
    if (pairs.length < 4) {
      setError("At least 4 point pairs are required.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const { data: cal } = await saveCalibration(matchId, {
        frame_index: frameIndex,
        image_points: pairs.map((p) => p.image),
        pitch_points: pairs.map((p) => p.pitch),
        court_width: PITCH_WIDTH,
        court_length: PITCH_LENGTH,
      });

      // Store quality assessment from response
      if (cal.quality) {
        setQuality({
          quality: cal.quality,
          avg_error: cal.avg_error,
          max_error: cal.max_error,
          details: cal.quality_details,
        });
        setShowOverlay(true);
      }

      if (cal.quality === "invalid") {
        setError(
          "Calibration saved but quality is invalid. Reprojection error is too high. " +
          "Please remove bad points and re-save."
        );
      } else if (cal.quality === "weak") {
        setSuccess(
          "Calibration saved. Quality is weak — consider improving point selection for more accurate movement metrics."
        );
      } else {
        setSuccess("Calibration saved successfully.");
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to save calibration.");
    } finally {
      setSaving(false);
    }
  };

  const onImgLoad = () => drawFrame();

  if (loading) {
    return (
      <>
        <Header title="Pitch Calibration" />
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      </>
    );
  }

  const qc = quality ? QUALITY_COLORS[quality.quality] || QUALITY_COLORS.weak : null;
  const perPoint = quality?.details?.per_point;
  const qualityWarnings = quality?.details?.warnings || [];

  return (
    <>
      <Header title={`Calibrate — ${match?.title || "Match"}`} />
      <PageContainer className="space-y-4">
        {/* Back link */}
        <button
          onClick={() => navigate(`/app/matches/${matchId}`)}
          className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-800"
        >
          <ArrowLeft size={16} /> Back to match
        </button>

        {/* Instructions */}
        <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
          <strong>How it works:</strong> Click a point on the <em>video frame</em> (left),
          then click the corresponding point on the <em>pitch diagram</em> (right).
          Repeat for at least 4 points. More points = more accurate.
          {clickMode === "pitch" && pendingImagePt && (
            <span className="ml-2 font-semibold text-amber-700">
              → Now click the matching point on the pitch diagram
            </span>
          )}
        </div>

        {/* Landmark guidance panel */}
        {showGuide && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <div className="flex items-center justify-between mb-1.5">
              <span className="flex items-center gap-1.5 font-semibold text-sm text-slate-800 dark:text-slate-100">
                <Info size={14} /> Calibration Tips
              </span>
              <button onClick={() => setShowGuide(false)} className="text-slate-400 hover:text-slate-600">
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <p className="font-semibold text-green-700 mb-0.5">Good landmarks:</p>
                <ul className="list-disc ml-4 space-y-0.5">
                  <li>Penalty-box corners (all 4 corners of each box)</li>
                  <li>Six-yard box corners</li>
                  <li>Halfway line — touchline intersections</li>
                  <li>Centre-circle — halfway line intersections</li>
                  <li>Field corners (if visible)</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-red-700 mb-0.5">Avoid:</p>
                <ul className="list-disc ml-4 space-y-0.5">
                  <li>Random points on grass (no clear reference)</li>
                  <li>Clustered points all near the centre circle</li>
                  <li>Ambiguous points on curved lines</li>
                  <li>Points where lines are occluded by players</li>
                </ul>
                <p className="mt-1.5 font-semibold text-blue-700">
                  Spread 6–8 points across the full visible pitch area.
                </p>
              </div>
            </div>
          </div>
        )}
        {!showGuide && (
          <button onClick={() => setShowGuide(true)} className="text-xs text-slate-400 hover:text-slate-600">
            <Info size={12} className="inline mr-1" />Show calibration tips
          </button>
        )}

        {/* Error / Success banners */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 flex items-center gap-2 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
            <AlertTriangle size={16} /> {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-700 flex items-center gap-2 dark:border-green-700 dark:bg-green-900/30 dark:text-green-300">
            <Check size={16} /> {success}
          </div>
        )}

        {/* ── Post-save quality feedback ────────────────────────────── */}
        {quality && qc && (
          <div className={`rounded-xl border ${qc.border} ${qc.bg} px-4 py-3`}>
            <div className="flex items-center gap-3 mb-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${qc.badge}`}>
                {quality.quality === "excellent" || quality.quality === "good" ? (
                  <Check size={12} />
                ) : (
                  <AlertTriangle size={12} />
                )}
                {quality.quality.charAt(0).toUpperCase() + quality.quality.slice(1)}
              </span>
              {quality.avg_error != null && (
                <span className={`text-xs ${qc.text}`}>
                  Avg error: <strong>{quality.avg_error.toFixed(2)} m</strong>
                </span>
              )}
              {quality.max_error != null && (
                <span className={`text-xs ${qc.text}`}>
                  Max error: <strong>{quality.max_error.toFixed(2)} m</strong>
                </span>
              )}
              {quality.details?.inlier_count != null && (
                <span className="text-xs text-slate-500">
                  Inliers: {quality.details.inlier_count}/{pairs.length}
                </span>
              )}
            </div>

            {qualityWarnings.length > 0 && (
              <div className="space-y-1">
                {qualityWarnings.map((w, i) => (
                  <div key={i} className={`flex items-start gap-2 text-xs ${qc.text}`}>
                    <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {quality.quality === "weak" && (
              <p className="mt-2 text-xs font-semibold text-amber-800">
                Recommendation: Remove poor points and add better-spread landmarks, then re-save.
              </p>
            )}
            {quality.quality === "invalid" && (
              <p className="mt-2 text-xs font-semibold text-red-800">
                This calibration is unusable. Clear points and start over with well-spread line intersections.
              </p>
            )}
          </div>
        )}

        {/* Canvases: video frame + pitch template */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Video frame */}
          <div className="app-section-card p-3">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-200">
                Video Frame
                {clickMode === "image" && frameUrl && (
                  <span className="ml-2 text-xs font-normal text-blue-600">← click here</span>
                )}
              </h3>
              {quality && (
                <button
                  onClick={() => setShowOverlay((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-blue-600"
                  title={showOverlay ? "Hide reprojection overlay" : "Show reprojection overlay"}
                >
                  {showOverlay ? <EyeOff size={13} /> : <Eye size={13} />}
                  {showOverlay ? "Hide overlay" : "Show overlay"}
                </button>
              )}
            </div>
            <div
              className={`relative overflow-hidden rounded-lg border-2 ${
                frameUrl
                  ? clickMode === "image" ? "border-blue-400 cursor-crosshair" : "border-gray-200 cursor-default"
                  : "border-gray-200"
              }`}
            >
              {frameUrl && (
                <img
                  ref={frameImgRef}
                  src={frameUrl}
                  onLoad={onImgLoad}
                  alt=""
                  className="hidden"
                />
              )}
              {frameUrl ? (
                <canvas
                  ref={frameCanvasRef}
                  onClick={handleFrameClick}
                  className="w-full"
                  style={{ imageRendering: "auto" }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                  <AlertTriangle size={28} className="mb-2" />
                  <p className="text-sm font-medium">Video frame not available</p>
                  <p className="text-xs mt-1 max-w-xs text-center">
                    {error || "Frame extraction has not completed. Check that the match has a video attached."}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Pitch template */}
          <div className="app-section-card p-3">
            <h3 className="mb-2 text-sm font-semibold text-gray-700 dark:text-slate-200">
              Pitch Diagram
              {clickMode === "pitch" && (
                <span className="ml-2 text-xs font-normal text-amber-600">← click matching point</span>
              )}
            </h3>
            <div
              className={`relative overflow-hidden rounded-lg border-2 ${
                clickMode === "pitch" ? "border-amber-400 cursor-crosshair" : "border-gray-200 cursor-default"
              }`}
            >
              <canvas
                ref={pitchCanvasRef}
                onClick={handlePitchClick}
                width={630}
                height={408}
                className="w-full"
              />
            </div>
            {showOverlay && quality && (
              <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-green-500" /> Accurate
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-red-500" /> Outlier
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-1.5 w-3 border border-blue-500 rotate-45" /> Reprojected
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Point pairs table with per-point error + delete */}
        {pairs.length > 0 && (
          <div className="app-section-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-700 dark:text-slate-200">
              Calibration Points ({pairs.length})
            </h3>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-xs">
                <thead className="text-gray-500 dark:text-slate-400">
                  <tr>
                    <th className="px-2 py-1 text-left">#</th>
                    <th className="px-2 py-1 text-left">Label</th>
                    <th className="px-2 py-1 text-right">Image (px)</th>
                    <th className="px-2 py-1 text-right">Pitch (m)</th>
                    {perPoint && <th className="px-2 py-1 text-right">Error (m)</th>}
                    {perPoint && <th className="px-2 py-1 text-center">Status</th>}
                    <th className="px-2 py-1 text-center w-8"></th>
                  </tr>
                </thead>
                <tbody className="text-gray-700 dark:text-slate-300">
                  {pairs.map((p, i) => {
                    const pp = perPoint?.[i];
                    const errColor = pp
                      ? pp.error > 5 ? "text-red-600 font-bold"
                        : pp.error > 2 ? "text-amber-600"
                        : "text-green-600"
                      : "";
                    return (
                      <tr key={i} className="border-t border-gray-100 dark:border-slate-700">
                        <td className="px-2 py-1">{i + 1}</td>
                        <td className="px-2 py-1">{p.label}</td>
                        <td className="px-2 py-1 text-right font-mono">
                          {p.image[0]}, {p.image[1]}
                        </td>
                        <td className="px-2 py-1 text-right font-mono">
                          {p.pitch[0]}, {p.pitch[1]}
                        </td>
                        {perPoint && (
                          <td className={`px-2 py-1 text-right font-mono ${errColor}`}>
                            {pp ? pp.error.toFixed(2) : "—"}
                          </td>
                        )}
                        {perPoint && (
                          <td className="px-2 py-1 text-center">
                            {pp ? (
                              pp.is_inlier ? (
                                <span className="text-green-600">inlier</span>
                              ) : (
                                <span className="text-red-600 font-bold">outlier</span>
                              )
                            ) : "—"}
                          </td>
                        )}
                        <td className="px-2 py-1 text-center">
                          <button
                            onClick={() => handleDeletePoint(i)}
                            className="text-slate-400 hover:text-red-500"
                            title={`Remove point ${i + 1}`}
                          >
                            <X size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleSave}
            disabled={pairs.length < 4 || saving}
            className="btn-primary"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {saving ? "Saving…" : "Save Calibration"}
          </button>
          <button
            onClick={handleUndo}
            disabled={pairs.length === 0 && !pendingImagePt}
            className="btn-secondary"
          >
            <Undo2 size={16} />
            Undo
          </button>
          <button
            onClick={handleClearAll}
            disabled={pairs.length === 0}
            className="btn-secondary border-red-200 text-red-600 hover:bg-red-50"
          >
            <Trash2 size={16} />
            Clear All
          </button>
          <span className="text-xs text-gray-400 dark:text-slate-500 ml-auto">
            {pairs.length < 4
              ? `Need ${4 - pairs.length} more point${4 - pairs.length === 1 ? "" : "s"}`
              : `${pairs.length} points — ready to save`}
          </span>
        </div>
      </PageContainer>
    </>
  );
}

// ─── Drawing Helpers ────────────────────────────────────────────────

function drawCross(ctx, x, y, color, label) {
  const size = 10;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, size * 0.7, 0, Math.PI * 2);
  ctx.stroke();

  if (label !== undefined) {
    ctx.fillStyle = color;
    ctx.font = "bold 12px sans-serif";
    ctx.fillText(String(label), x + size + 3, y - 3);
  }
  ctx.restore();
}
