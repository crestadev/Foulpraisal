import { useMemo } from "react";
import { MapPin, Users } from "lucide-react";

const TEAM_COLORS = { 1: "#3b82f6", 2: "#ef4444" };
const UNKNOWN_COLOR = "#6b7280";
const PAD = 16;

/**
 * Advanced mini-pitch SVG showing estimated incident location
 * with nearby player markers, incident zone glow, and zone classification.
 *
 * Self-contained: accepts raw analytics + candidate, computes localization internally.
 */
export default function IncidentMiniPitch({ analytics, candidate, compact = false }) {
  const localization = useMemo(
    () => computeIncidentLocalization(analytics, candidate),
    [analytics, candidate],
  );

  if (!localization) {
    return (
      <div
        className={`rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 text-center ${
          compact ? "py-4" : "py-6"
        }`}
      >
        <MapPin size={compact ? 18 : 24} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
        <p className={`${compact ? "text-[10px]" : "text-xs"} font-medium text-slate-500 dark:text-slate-400`}>
          Estimated Incident Location Unavailable
        </p>
        <p className={`${compact ? "text-[9px]" : "text-[11px]"} text-slate-400 dark:text-slate-500 mt-0.5`}>
          Requires valid calibration and projected tracking data
        </p>
      </div>
    );
  }

  const {
    center,
    radius,
    nearbyPlayers,
    farPlayers,
    zoneLabel,
    pitchDimensions,
    snapshotFrame,
  } = localization;

  const pitchL = pitchDimensions.length;
  const pitchW = pitchDimensions.width;
  const svgW = pitchL + PAD * 2;
  const svgH = pitchW + PAD * 2;
  const isFullPitch = pitchL >= 90 && pitchL <= 120 && pitchW >= 55 && pitchW <= 80;
  const dotR = compact
    ? Math.max(pitchL * 0.01, 0.6)
    : Math.max(pitchL * 0.012, 0.8);

  const team1Near = nearbyPlayers.filter((p) => p.team === 1).length;
  const team2Near = nearbyPlayers.filter((p) => p.team === 2).length;

  // Unique gradient IDs (multiple instances may coexist)
  const gid = candidate?.incident_id || "default";

  return (
    <div
      className={
        compact
          ? "rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3"
          : "rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4"
      }
    >
      {!compact && (
        <div className="flex items-center justify-between mb-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <MapPin size={14} className="text-amber-500" />
              Estimated Incident Location
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Calibrated tracking estimate · Nearest frame {snapshotFrame}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-300 px-2.5 py-1 text-[11px] font-semibold">
            <MapPin size={10} />
            {zoneLabel}
          </span>
        </div>
      )}

      {compact && (
        <h4 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-2">
          Estimated Incident Zone
        </h4>
      )}

      <div
        className="mx-auto w-full overflow-hidden rounded-lg"
        style={{ maxWidth: compact ? 300 : 420 }}
      >
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full"
          style={{ background: "#16a34a" }}
        >
          <defs>
            <radialGradient id={`ig-${gid}`}>
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.55" />
              <stop offset="35%" stopColor="#f59e0b" stopOpacity="0.25" />
              <stop offset="65%" stopColor="#f59e0b" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`ic-${gid}`}>
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.2" />
            </radialGradient>
          </defs>

          {/* Pitch boundary */}
          <rect
            x={PAD} y={PAD} width={pitchL} height={pitchW}
            fill="none" stroke="white" strokeWidth={0.4}
          />
          {/* Center line */}
          <line
            x1={PAD + pitchL / 2} y1={PAD}
            x2={PAD + pitchL / 2} y2={PAD + pitchW}
            stroke="white" strokeWidth={0.25}
          />
          {/* Center circle */}
          <circle
            cx={PAD + pitchL / 2} cy={PAD + pitchW / 2}
            r={Math.min(pitchW, pitchL) * 0.13}
            fill="none" stroke="white" strokeWidth={0.25}
          />
          <circle cx={PAD + pitchL / 2} cy={PAD + pitchW / 2} r={0.4} fill="white" />

          {isFullPitch && <PitchMarkings pad={PAD} l={pitchL} w={pitchW} />}

          {/* ── Incident zone outer glow (pulsing) ── */}
          <circle
            cx={PAD + center.x} cy={PAD + center.y}
            r={radius * 1.8}
            fill={`url(#ig-${gid})`}
          >
            <animate
              attributeName="r"
              values={`${radius * 1.5};${radius * 1.9};${radius * 1.5}`}
              dur="3s" repeatCount="indefinite"
            />
          </circle>

          {/* Inner zone ring (dashed) */}
          <circle
            cx={PAD + center.x} cy={PAD + center.y}
            r={radius * 0.7}
            fill={`url(#ic-${gid})`}
            stroke="#f59e0b" strokeWidth={0.3} strokeDasharray="1.5,0.8"
          />

          {/* Far players (dimmed) */}
          {farPlayers.map((p) => (
            <circle
              key={`f-${p.id}`}
              cx={PAD + clamp(p.x, 0, pitchL)}
              cy={PAD + clamp(p.y, 0, pitchW)}
              r={dotR * 0.7}
              fill={TEAM_COLORS[p.team] || UNKNOWN_COLOR}
              opacity={0.25}
            />
          ))}

          {/* Nearby players (bright with halos) */}
          {nearbyPlayers.map((p) => (
            <g key={`n-${p.id}`}>
              <circle
                cx={PAD + clamp(p.x, 0, pitchL)}
                cy={PAD + clamp(p.y, 0, pitchW)}
                r={dotR * 2}
                fill={TEAM_COLORS[p.team] || UNKNOWN_COLOR}
                opacity={0.15}
              />
              <circle
                cx={PAD + clamp(p.x, 0, pitchL)}
                cy={PAD + clamp(p.y, 0, pitchW)}
                r={dotR}
                fill={TEAM_COLORS[p.team] || UNKNOWN_COLOR}
                stroke="white" strokeWidth={0.3}
              />
              {!compact && (
                <text
                  x={PAD + clamp(p.x, 0, pitchL)}
                  y={PAD + clamp(p.y, 0, pitchW) - dotR * 1.8}
                  textAnchor="middle"
                  fontSize={Math.max(pitchL * 0.014, 1.2)}
                  fill="white" fontWeight="600"
                  style={{ textShadow: "0 0 2px rgba(0,0,0,0.6)" }}
                >
                  {p.id}
                </text>
              )}
            </g>
          ))}

          {/* ── Incident center marker ── */}
          <circle
            cx={PAD + center.x} cy={PAD + center.y} r={1.5}
            fill="none" stroke="#fbbf24" strokeWidth={0.3} opacity={0.6}
          />
          <circle
            cx={PAD + center.x} cy={PAD + center.y} r={0.7}
            fill="#fbbf24" stroke="white" strokeWidth={0.25}
          >
            <animate
              attributeName="r" values="0.5;0.9;0.5"
              dur="2s" repeatCount="indefinite"
            />
          </circle>

          {/* Crosshair */}
          <line
            x1={PAD + center.x - 2.5} y1={PAD + center.y}
            x2={PAD + center.x - 1.2} y2={PAD + center.y}
            stroke="#fbbf24" strokeWidth={0.2} opacity={0.5}
          />
          <line
            x1={PAD + center.x + 1.2} y1={PAD + center.y}
            x2={PAD + center.x + 2.5} y2={PAD + center.y}
            stroke="#fbbf24" strokeWidth={0.2} opacity={0.5}
          />
          <line
            x1={PAD + center.x} y1={PAD + center.y - 2.5}
            x2={PAD + center.x} y2={PAD + center.y - 1.2}
            stroke="#fbbf24" strokeWidth={0.2} opacity={0.5}
          />
          <line
            x1={PAD + center.x} y1={PAD + center.y + 1.2}
            x2={PAD + center.x} y2={PAD + center.y + 2.5}
            stroke="#fbbf24" strokeWidth={0.2} opacity={0.5}
          />
        </svg>
      </div>

      {/* Footer: nearby player count + team breakdown */}
      <div className={`flex items-center justify-between ${compact ? "mt-1.5" : "mt-2.5"}`}>
        <div
          className={`flex items-center gap-3 ${compact ? "text-[10px]" : "text-[11px]"} text-slate-500`}
        >
          <span className="flex items-center gap-1">
            <Users size={compact ? 9 : 11} />
            {nearbyPlayers.length} player{nearbyPlayers.length !== 1 ? "s" : ""} near incident
          </span>
          {team1Near > 0 && (
            <span className="flex items-center gap-1">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ background: TEAM_COLORS[1] }}
              />
              {team1Near}
            </span>
          )}
          {team2Near > 0 && (
            <span className="flex items-center gap-1">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ background: TEAM_COLORS[2] }}
              />
              {team2Near}
            </span>
          )}
        </div>
        {compact && (
          <span className="text-[10px] font-medium text-amber-600">{zoneLabel}</span>
        )}
      </div>
    </div>
  );
}

/* ── Pitch markings for full-size pitch ── */
function PitchMarkings({ pad, l, w }) {
  const penAreaL = 16.5;
  const penAreaW = 40.3;
  const goalAreaL = 5.5;
  const goalAreaW = 18.32;
  const penSpotDist = 11;
  const penY = (w - penAreaW) / 2;
  const goalY = (w - goalAreaW) / 2;
  return (
    <>
      <rect x={pad} y={pad + penY} width={penAreaL} height={penAreaW} fill="none" stroke="white" strokeWidth={0.25} />
      <rect x={pad} y={pad + goalY} width={goalAreaL} height={goalAreaW} fill="none" stroke="white" strokeWidth={0.25} />
      <circle cx={pad + penSpotDist} cy={pad + w / 2} r={0.35} fill="white" />
      <rect x={pad + l - penAreaL} y={pad + penY} width={penAreaL} height={penAreaW} fill="none" stroke="white" strokeWidth={0.25} />
      <rect x={pad + l - goalAreaL} y={pad + goalY} width={goalAreaL} height={goalAreaW} fill="none" stroke="white" strokeWidth={0.25} />
      <circle cx={pad + l - penSpotDist} cy={pad + w / 2} r={0.35} fill="white" />
    </>
  );
}

/* ── Helpers ── */
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function getZoneLabel(cx, cy, pitchL, pitchW) {
  const penAreaL = 16.5;
  const penAreaHalfW = 20.15;
  const midY = pitchW / 2;

  // Special zones
  if (cx <= penAreaL && Math.abs(cy - midY) <= penAreaHalfW)
    return "Penalty Area (Left)";
  if (cx >= pitchL - penAreaL && Math.abs(cy - midY) <= penAreaHalfW)
    return "Penalty Area (Right)";

  const distToCenter = Math.sqrt(
    (cx - pitchL / 2) ** 2 + (cy - midY) ** 2,
  );
  if (distToCenter < Math.min(pitchW, pitchL) * 0.13) return "Centre Circle";

  const xLabel =
    cx < pitchL / 3
      ? "Defensive"
      : cx > (2 * pitchL) / 3
        ? "Attacking"
        : "Midfield";
  const yLabel =
    cy < pitchW * 0.3
      ? "Left Wing"
      : cy > pitchW * 0.7
        ? "Right Wing"
        : "Central";

  if (yLabel === "Central") return `Central ${xLabel}`;
  return `${yLabel} · ${xLabel} Third`;
}

/**
 * Compute incident localization data from analytics + candidate.
 *
 * Returns null if calibration / projection data is insufficient.
 * Otherwise returns { center, radius, nearbyPlayers, farPlayers, zoneLabel, ... }.
 */
export function computeIncidentLocalization(analytics, candidate) {
  if (!analytics?.pitch_positions?.length) return null;
  if (!analytics?.pitch_dimensions) return null;
  if (candidate?.start_time_s == null || candidate?.end_time_s == null)
    return null;

  const { pitch_positions, pitch_dimensions, summary } = analytics;

  // Compute FPS from summary or fall back to 24
  const fps =
    summary?.frame_count && summary?.duration_sec
      ? summary.frame_count / summary.duration_sec
      : 24;

  const startFrame = Math.round(candidate.start_time_s * fps);
  const endFrame = Math.round(candidate.end_time_s * fps);
  const midFrame = Math.round((startFrame + endFrame) / 2);

  // 1. Prefer a snapshot that falls inside the candidate window
  let bestSnap = null;
  let bestDist = Infinity;

  for (const snap of pitch_positions) {
    if (!snap.players?.length) continue;
    const d = Math.abs(snap.frame - midFrame);
    const inWindow = snap.frame >= startFrame && snap.frame <= endFrame;
    if (inWindow && d < bestDist) {
      bestSnap = snap;
      bestDist = d;
    }
  }

  // 2. Fallback: nearest snapshot to the midpoint
  if (!bestSnap) {
    bestDist = Infinity;
    for (const snap of pitch_positions) {
      if (!snap.players?.length) continue;
      const d = Math.abs(snap.frame - midFrame);
      if (d < bestDist) {
        bestDist = d;
        bestSnap = snap;
      }
    }
  }

  if (!bestSnap?.players?.length || bestSnap.players.length < 2) return null;

  const players = bestSnap.players;

  // Find incident center: closest pair of players (prefer cross-team interaction)
  let minDist = Infinity;
  let pairA = null;
  let pairB = null;

  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const dx = players[i].x - players[j].x;
      const dy = players[i].y - players[j].y;
      const d = Math.sqrt(dx * dx + dy * dy);
      // 25% bias toward cross-team pairs (fouls usually involve opposing players)
      const crossTeam =
        players[i].team !== players[j].team &&
        players[i].team > 0 &&
        players[j].team > 0;
      const effectiveD = crossTeam ? d * 0.75 : d;
      if (effectiveD < minDist) {
        minDist = effectiveD;
        pairA = players[i];
        pairB = players[j];
      }
    }
  }

  if (!pairA || !pairB) return null;

  const center = {
    x: (pairA.x + pairB.x) / 2,
    y: (pairA.y + pairB.y) / 2,
  };

  // Distances from incident center
  const withDist = players.map((p) => ({
    ...p,
    dist: Math.sqrt((p.x - center.x) ** 2 + (p.y - center.y) ** 2),
  }));
  withDist.sort((a, b) => a.dist - b.dist);

  // Zone radius: 4th-nearest player distance, clamped to [5, 20] metres
  const r4 = withDist[Math.min(3, withDist.length - 1)]?.dist || 8;
  const incidentRadius = Math.max(5, Math.min(20, r4));

  const nearby = withDist.filter((p) => p.dist <= incidentRadius * 1.5);
  const far = withDist.filter((p) => p.dist > incidentRadius * 1.5);

  const zoneLabel = getZoneLabel(
    center.x,
    center.y,
    pitch_dimensions.length,
    pitch_dimensions.width,
  );

  return {
    center,
    radius: incidentRadius,
    nearbyPlayers: nearby,
    farPlayers: far,
    allPlayers: players,
    zoneLabel,
    snapshotFrame: bestSnap.frame,
    frameDist: bestDist,
    pitchDimensions: pitch_dimensions,
  };
}
