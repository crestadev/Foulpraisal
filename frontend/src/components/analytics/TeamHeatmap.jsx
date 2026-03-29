import { useRef, useEffect, useMemo } from "react";
import { AlertTriangle } from "lucide-react";

const DEFAULT_LABELS = { 1: "Team 1", 2: "Team 2" };
const TEAM_COLORS = {
  1: [59, 130, 246],   // blue-500 RGB
  2: [239, 68, 68],    // red-500 RGB
};
const PAD = 24;

/**
 * Side-by-side team density heatmaps drawn on a pitch background.
 *
 * Props:
 *   teamHeatmaps   – { cell_size, grid_rows, grid_cols, team_1: [[]], team_2: [[]] }
 *   pitchDimensions – { width, length } in metres
 *   calibrationStatus – string
 */
export default function TeamHeatmap({
  teamHeatmaps,
  pitchDimensions,
  calibrationStatus,
  teamNames,
}) {
  const TEAM_LABELS = {
    1: teamNames?.team_1 || DEFAULT_LABELS[1],
    2: teamNames?.team_2 || DEFAULT_LABELS[2],
  };
  if (!teamHeatmaps || !teamHeatmaps.team_1 || !teamHeatmaps.team_2) {
    if (calibrationStatus !== "calibrated") {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 py-6 px-4 text-sm text-slate-500">
          <AlertTriangle size={16} className="text-amber-500 shrink-0" />
          Heatmap data requires pitch calibration.
        </div>
      );
    }
    return null;
  }

  return (
    <div className="rounded-xl bg-white dark:bg-slate-800 p-5 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
        Team Heatmaps
      </h3>
      <p className="mb-3 text-xs text-slate-400">
        Player density across the pitch — darker = more time spent
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <HeatmapCard
          label={TEAM_LABELS[1]}
          grid={teamHeatmaps.team_1}
          gridRows={teamHeatmaps.grid_rows}
          gridCols={teamHeatmaps.grid_cols}
          rgb={TEAM_COLORS[1]}
          pitchDimensions={pitchDimensions}
        />
        <HeatmapCard
          label={TEAM_LABELS[2]}
          grid={teamHeatmaps.team_2}
          gridRows={teamHeatmaps.grid_rows}
          gridCols={teamHeatmaps.grid_cols}
          rgb={TEAM_COLORS[2]}
          pitchDimensions={pitchDimensions}
        />
      </div>
    </div>
  );
}


function HeatmapCard({ label, grid, gridRows, gridCols, rgb, pitchDimensions }) {
  const canvasRef = useRef(null);
  const pitchL = pitchDimensions?.length || 105;
  const pitchW = pitchDimensions?.width || 68;

  // Canvas resolution: pitch size in metres × scale factor
  const SCALE = 4; // px per metre for crisp rendering
  const cW = Math.round(pitchL * SCALE);
  const cH = Math.round(pitchW * SCALE);
  const cellW = cW / gridCols;
  const cellH = cH / gridRows;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid) return;
    const ctx = canvas.getContext("2d");
    canvas.width = cW;
    canvas.height = cH;

    // Draw pitch background
    ctx.fillStyle = "#16a34a";
    ctx.fillRect(0, 0, cW, cH);

    // Draw heatmap cells with blur for smooth appearance
    ctx.save();
    ctx.filter = "blur(6px)";
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const val = grid[r]?.[c] ?? 0;
        if (val <= 0.01) continue;
        const alpha = Math.min(val * 0.85, 0.85);
        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
        ctx.fillRect(
          Math.floor(c * cellW),
          Math.floor(r * cellH),
          Math.ceil(cellW) + 1,
          Math.ceil(cellH) + 1
        );
      }
    }
    ctx.restore();

    // Draw pitch lines on top
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, cW, cH);

    // Center line
    ctx.beginPath();
    ctx.moveTo(cW / 2, 0);
    ctx.lineTo(cW / 2, cH);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(cW / 2, cH / 2, Math.min(cW, cH) * 0.13, 0, Math.PI * 2);
    ctx.stroke();

    // Center spot
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.arc(cW / 2, cH / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }, [grid, gridRows, gridCols, rgb, cW, cH, cellW, cellH]);

  return (
    <div className="rounded-lg border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span
          className="inline-block h-3 w-3 rounded-full"
          style={{ background: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` }}
        />
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      </div>
      <div className="overflow-hidden rounded-md">
        <canvas
          ref={canvasRef}
          className="w-full"
          style={{ aspectRatio: `${pitchL} / ${pitchW}`, imageRendering: "auto" }}
        />
      </div>
      {/* Intensity legend */}
      <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-400 dark:text-slate-500">
        <span>Low</span>
        <div
          className="h-1.5 flex-1 rounded-full"
          style={{
            background: `linear-gradient(to right, rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.05), rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.85))`,
          }}
        />
        <span>High</span>
      </div>
    </div>
  );
}
