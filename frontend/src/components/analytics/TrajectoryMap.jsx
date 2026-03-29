import { useState, useMemo } from "react";
import { AlertTriangle } from "lucide-react";

const TEAM_COLORS = { 1: "#3b82f6", 2: "#ef4444" };
const UNKNOWN_COLOR = "#6b7280";
const PAD = 24;

const TRAIL_OPTIONS = [
  { label: "Short", value: 25 },
  { label: "Medium", value: 50 },
  { label: "Full", value: Infinity },
];

/**
 * Top-down pitch with player trajectory trails.
 *
 * Props:
 *   trajectories   – { sample_interval, players: { pid: { team, points: [{frame,x,y}] } } }
 *   pitchDimensions – { width, length } in metres
 *   calibrationStatus – string
 */
export default function TrajectoryMap({
  trajectories,
  pitchDimensions,
  calibrationStatus,
}) {
  const [trailLen, setTrailLen] = useState(25);
  const [selectedPlayer, setSelectedPlayer] = useState("all");

  const players = trajectories?.players || {};
  const playerIds = useMemo(
    () => Object.keys(players).sort((a, b) => Number(a) - Number(b)),
    [players]
  );

  const pitchL = pitchDimensions?.length || 105;
  const pitchW = pitchDimensions?.width || 68;
  const svgW = pitchL + PAD * 2;
  const svgH = pitchW + PAD * 2;
  const isFullPitch = pitchL >= 90 && pitchL <= 120 && pitchW >= 55 && pitchW <= 80;

  // Build visible trails based on trailing window & player filter
  const trails = useMemo(() => {
    const result = [];
    const ids = selectedPlayer === "all" ? playerIds : [selectedPlayer];
    for (const pid of ids) {
      const p = players[pid];
      if (!p || !p.points || p.points.length < 2) continue;
      const pts = trailLen === Infinity ? p.points : p.points.slice(-trailLen);
      result.push({ pid, team: p.team, points: pts });
    }
    return result;
  }, [players, playerIds, selectedPlayer, trailLen]);

  // Adaptive opacity: dim trails when many players shown
  const trailCount = trails.length;
  const strokeOp = trailCount > 10 ? 0.35 : trailCount > 5 ? 0.45 : 0.6;

  if (!trajectories || playerIds.length === 0) {
    if (calibrationStatus !== "calibrated") {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 py-6 px-4 text-sm text-slate-500 dark:text-slate-400">
          <AlertTriangle size={16} className="text-amber-500 shrink-0" />
          Trajectory data requires pitch calibration.
        </div>
      );
    }
    return null;
  }

  return (
    <div className="rounded-xl bg-white dark:bg-slate-800 p-5 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
        Player Trajectories
      </h3>
      <p className="mb-3 text-xs text-slate-400">
        Movement trails projected onto the pitch
        {!trajectories ? "" : ` · ${Object.keys(players).length} players tracked`}
      </p>

      {/* Controls */}
      <div className="mb-3 flex flex-wrap items-center gap-4">
        {/* Trail length */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">Trail:</span>
          {TRAIL_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              onClick={() => setTrailLen(opt.value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                trailLen === opt.value
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Player selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">Player:</span>
          <select
            value={selectedPlayer}
            onChange={(e) => setSelectedPlayer(e.target.value)}
            className="rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="all">All players</option>
            {playerIds.map((pid) => (
              <option key={pid} value={pid}>
                #{pid} (Team {players[pid].team})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SVG pitch */}
      <div className="mx-auto w-full overflow-hidden rounded-lg" style={{ maxWidth: 720 }}>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full" style={{ background: "#16a34a" }}>
          {/* Pitch boundary */}
          <rect x={PAD} y={PAD} width={pitchL} height={pitchW} fill="none" stroke="white" strokeWidth={0.5} />
          {/* Center line */}
          <line x1={PAD + pitchL / 2} y1={PAD} x2={PAD + pitchL / 2} y2={PAD + pitchW} stroke="white" strokeWidth={0.3} />
          {/* Center circle */}
          <circle cx={PAD + pitchL / 2} cy={PAD + pitchW / 2} r={Math.min(pitchW, pitchL) * 0.13} fill="none" stroke="white" strokeWidth={0.3} />
          <circle cx={PAD + pitchL / 2} cy={PAD + pitchW / 2} r={0.5} fill="white" />
          {isFullPitch && <FullPitchMarkings pad={PAD} l={pitchL} w={pitchW} />}

          {/* Trajectory polylines */}
          {trails.map(({ pid, team, points }) => {
            const color = TEAM_COLORS[team] || UNKNOWN_COLOR;
            const d = points
              .map((pt, i) => {
                const cx = Math.max(0, Math.min(pitchL, pt.x));
                const cy = Math.max(0, Math.min(pitchW, pt.y));
                return `${i === 0 ? "M" : "L"}${PAD + cx},${PAD + cy}`;
              })
              .join(" ");

            const last = points[points.length - 1];
            const lastX = Math.max(0, Math.min(pitchL, last.x));
            const lastY = Math.max(0, Math.min(pitchW, last.y));

            return (
              <g key={pid}>
                <path d={d} fill="none" stroke={color} strokeWidth={0.6} strokeOpacity={strokeOp} strokeLinejoin="round" />
                {/* Current position dot */}
                <circle
                  cx={PAD + lastX}
                  cy={PAD + lastY}
                  r={Math.max(pitchL * 0.01, 0.7)}
                  fill={color}
                  stroke="white"
                  strokeWidth={0.25}
                />
                <text
                  x={PAD + lastX}
                  y={PAD + lastY - Math.max(pitchL * 0.014, 1)}
                  textAnchor="middle"
                  fontSize={Math.max(pitchL * 0.016, 1.3)}
                  fill="white"
                  fontWeight="600"
                  style={{ textShadow: "0 0 2px rgba(0,0,0,0.6)" }}
                >
                  {pid}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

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
        <span className="text-slate-400 ml-auto">
          {Object.keys(players).length} players tracked
        </span>
      </div>
    </div>
  );
}

function FullPitchMarkings({ pad, l, w }) {
  const penAreaL = 16.5;
  const penAreaW = 40.3;
  const goalAreaL = 5.5;
  const goalAreaW = 18.32;
  const penSpotDist = 11;
  const penY = (w - penAreaW) / 2;
  const goalY = (w - goalAreaW) / 2;

  return (
    <>
      <rect x={pad} y={pad + penY} width={penAreaL} height={penAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      <rect x={pad} y={pad + goalY} width={goalAreaL} height={goalAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      <circle cx={pad + penSpotDist} cy={pad + w / 2} r={0.4} fill="white" />
      <rect x={pad + l - penAreaL} y={pad + penY} width={penAreaL} height={penAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      <rect x={pad + l - goalAreaL} y={pad + goalY} width={goalAreaL} height={goalAreaW} fill="none" stroke="white" strokeWidth={0.3} />
      <circle cx={pad + l - penSpotDist} cy={pad + w / 2} r={0.4} fill="white" />
    </>
  );
}
