import { useState, useMemo } from "react";
import { AlertTriangle } from "lucide-react";

const TEAM_COLORS = { 1: "#3b82f6", 2: "#ef4444" };
const UNKNOWN_COLOR = "#6b7280";

// SVG drawing padding (px) around the pitch
const PAD = 24;

/**
 * Top-down pitch map showing projected player positions.
 *
 * Props:
 *   pitchPositions – array of snapshots: [{ frame, players, diag }]
 *   pitchDimensions – { width, length } in metres (from calibration)
 *   calibrationStatus – "calibrated" | "not_calibrated" | "invalid"
 *   calibrationWarnings – string[] | null
 *   calibrationPointCount – number
 *   calibrationQuality – "excellent" | "good" | "weak" | "invalid" | null
 *   calibrationAvgError – number | null
 *   calibrationMaxError – number | null
 */
export default function PitchMap({
  pitchPositions,
  pitchDimensions,
  calibrationStatus,
  calibrationWarnings,
  calibrationPointCount,
  calibrationQuality,
  calibrationAvgError,
  calibrationMaxError,
}) {
  const snapshots = pitchPositions || [];
  const [idx, setIdx] = useState(() => Math.floor(snapshots.length / 2));

  const snapshot = snapshots[idx] || null;
  const diag = snapshot?.diag || null;

  // Determine pitch extents from calibration or fall back to data bounds
  const { pitchW, pitchL } = useMemo(() => {
    if (pitchDimensions) {
      return { pitchW: pitchDimensions.width, pitchL: pitchDimensions.length };
    }
    let maxX = 0, maxY = 0;
    for (const snap of snapshots) {
      if (!snap.players || !Array.isArray(snap.players)) continue;
      for (const p of snap.players) {
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
    return { pitchW: Math.max(maxY, 1), pitchL: Math.max(maxX, 1) };
  }, [pitchDimensions, snapshots]);

  // Filter only valid in-bounds players for rendering
  const validPlayers = useMemo(() => {
    if (!snapshot || !Array.isArray(snapshot.players)) return [];
    return snapshot.players.filter((p) => {
      if (p.x == null || p.y == null) return false;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
      // Allow small tolerance matching backend
      const tol = 2;
      if (p.x < -tol || p.x > pitchL + tol) return false;
      if (p.y < -tol || p.y > pitchW + tol) return false;
      return true;
    });
  }, [snapshot, pitchL, pitchW]);

  if (!snapshots.length) {
    return (
      <div className="rounded-xl bg-white dark:bg-slate-800 p-5 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Top-Down Pitch View</h3>
        <p className="text-xs text-slate-400">No projected position data available for this analysis.</p>
      </div>
    );
  }

  // SVG internal dimensions (coordinate space)
  const svgW = pitchL + PAD * 2;
  const svgH = pitchW + PAD * 2;

  // Whether dimensions look like a full-size football pitch
  const isFullPitch = pitchL >= 90 && pitchL <= 120 && pitchW >= 55 && pitchW <= 80;

  const hasWarnings = calibrationWarnings && calibrationWarnings.length > 0;

  return (
    <div className="rounded-xl bg-white dark:bg-slate-800 p-5 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
        Top-Down Pitch View
      </h3>
      <p className="mb-3 text-xs text-slate-400">
        Projected player positions from calibrated camera
      </p>

      {/* Calibration warnings */}
      {hasWarnings && (
        <div className="mb-3 rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2">
          {calibrationWarnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-500" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Calibration quality + projection debug strip */}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-slate-50 dark:bg-slate-700 px-3 py-2 text-xs font-mono text-slate-600 dark:text-slate-300">
        {calibrationQuality && (
          <>
            <span className={
              calibrationQuality === "excellent" || calibrationQuality === "good"
                ? "text-green-700 font-semibold"
                : calibrationQuality === "weak"
                ? "text-amber-700 font-semibold"
                : "text-red-700 font-semibold"
            }>
              Quality: {calibrationQuality}
            </span>
            {calibrationAvgError != null && (
              <span className="text-slate-500">
                Err: {calibrationAvgError.toFixed(1)}m avg
                {calibrationMaxError != null && ` / ${calibrationMaxError.toFixed(1)}m max`}
              </span>
            )}
            <span className="text-slate-400">|</span>
          </>
        )}
        <span className={calibrationStatus === "calibrated" ? "text-green-600" : "text-amber-600"}>
          Cal: {calibrationStatus || "unknown"}
          {calibrationPointCount > 0 && ` (${calibrationPointCount} pts)`}
        </span>
        {diag && (
          <>
            <span className="text-slate-400">|</span>
            <span>Frame {snapshot.frame}</span>
            <span className="text-slate-400">|</span>
            <span>
              Projected:{" "}
              <span className="font-semibold text-green-700">{diag.projected_ok}</span>
              {" / "}
              <span className="font-semibold text-slate-800">{diag.total_tracked}</span>
            </span>
            {(diag.rejected_outside_quad > 0 || diag.rejected_out_of_bounds > 0 ||
              diag.rejected_non_finite > 0 || diag.rejected_no_foot_point > 0) && (
              <>
                <span className="text-slate-400">|</span>
                <span className="text-amber-600">
                  Rejected: {
                    diag.rejected_outside_quad +
                    diag.rejected_out_of_bounds +
                    diag.rejected_non_finite +
                    diag.rejected_no_foot_point
                  }
                  {diag.rejected_outside_quad > 0 && (
                    <span className="text-slate-400"> (quad: {diag.rejected_outside_quad})</span>
                  )}
                  {diag.rejected_out_of_bounds > 0 && (
                    <span className="text-slate-400"> (oob: {diag.rejected_out_of_bounds})</span>
                  )}
                </span>
              </>
            )}
          </>
        )}
      </div>

      {/* Pitch SVG */}
      <div
        className="mx-auto w-full overflow-hidden rounded-lg"
        style={{ maxWidth: 720 }}
      >
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full"
          style={{ background: "#16a34a" }}
        >
          {/* Pitch boundary */}
          <rect
            x={PAD}
            y={PAD}
            width={pitchL}
            height={pitchW}
            fill="none"
            stroke="white"
            strokeWidth={0.5}
          />

          {/* Center line */}
          <line
            x1={PAD + pitchL / 2}
            y1={PAD}
            x2={PAD + pitchL / 2}
            y2={PAD + pitchW}
            stroke="white"
            strokeWidth={0.3}
          />

          {/* Center circle */}
          <circle
            cx={PAD + pitchL / 2}
            cy={PAD + pitchW / 2}
            r={Math.min(pitchW, pitchL) * 0.13}
            fill="none"
            stroke="white"
            strokeWidth={0.3}
          />

          {/* Center spot */}
          <circle
            cx={PAD + pitchL / 2}
            cy={PAD + pitchW / 2}
            r={0.5}
            fill="white"
          />

          {isFullPitch && <FullPitchMarkings pad={PAD} l={pitchL} w={pitchW} />}

          {/* Player dots — only validated positions */}
          {validPlayers.map((p) => {
            // Clamp to pitch bounds for rendering (tolerance points)
            const cx = Math.max(0, Math.min(pitchL, p.x));
            const cy = Math.max(0, Math.min(pitchW, p.y));
            return (
              <g key={p.id}>
                <circle
                  cx={PAD + cx}
                  cy={PAD + cy}
                  r={Math.max(pitchL * 0.012, 0.8)}
                  fill={TEAM_COLORS[p.team] || UNKNOWN_COLOR}
                  stroke="white"
                  strokeWidth={0.25}
                />
                <text
                  x={PAD + cx}
                  y={PAD + cy - Math.max(pitchL * 0.016, 1.2)}
                  textAnchor="middle"
                  fontSize={Math.max(pitchL * 0.018, 1.5)}
                  fill="white"
                  fontWeight="600"
                  style={{ textShadow: "0 0 2px rgba(0,0,0,0.6)" }}
                >
                  {p.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Snapshot slider */}
      {snapshots.length > 1 && (
        <div className="mt-3 flex items-center gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">Frame</span>
          <input
            type="range"
            min={0}
            max={snapshots.length - 1}
            value={idx}
            onChange={(e) => setIdx(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-gray-200 accent-blue-600"
          />
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0 w-12 text-right">
            {snapshot?.frame ?? "—"}
          </span>
        </div>
      )}

      {/* Legend */}
      <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: TEAM_COLORS[1] }} />
          Team 1
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: TEAM_COLORS[2] }} />
          Team 2
        </span>
      </div>
    </div>
  );
}

/**
 * Extra markings for a full-size football pitch (penalty areas, goal areas, spots).
 */
function FullPitchMarkings({ pad, l, w }) {
  // Standard FIFA proportions (percentages of pitch length/width)
  const penAreaL = 16.5;       // 16.5m
  const penAreaW = 40.3;       // 40.3m (20.15m either side of centre)
  const goalAreaL = 5.5;
  const goalAreaW = 18.32;
  const penSpotDist = 11;

  const penY = (w - penAreaW) / 2;
  const goalY = (w - goalAreaW) / 2;

  return (
    <>
      {/* Left penalty area */}
      <rect x={pad} y={pad + penY} width={penAreaL} height={penAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      {/* Left goal area */}
      <rect x={pad} y={pad + goalY} width={goalAreaL} height={goalAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      {/* Left penalty spot */}
      <circle cx={pad + penSpotDist} cy={pad + w / 2} r={0.4} fill="white" />

      {/* Right penalty area */}
      <rect x={pad + l - penAreaL} y={pad + penY} width={penAreaL} height={penAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      {/* Right goal area */}
      <rect x={pad + l - goalAreaL} y={pad + goalY} width={goalAreaL} height={goalAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      {/* Right penalty spot */}
      <circle cx={pad + l - penSpotDist} cy={pad + w / 2} r={0.4} fill="white" />
    </>
  );
}
