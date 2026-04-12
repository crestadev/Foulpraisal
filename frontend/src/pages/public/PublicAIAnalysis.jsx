/**
 * PublicAIAnalysis — Dedicated full-page AI analysis view for a published match.
 * Accessible at /:orgSlug/matches/:id/analysis
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft, Sparkles, Play, Users, PieChart, ShieldCheck, Flame,
  Route as RouteIcon, BarChart3, Zap, Trophy, ChevronDown, ChevronUp,
} from "lucide-react";
import { getPublicMatch } from "../../api/publicApi";
import { PublicTeamLogo } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

const GLASS = "rounded-2xl border border-slate-200/40 bg-white/50 backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/50";

/* ── helpers ────────────────────────────────────────────────────── */
function getModule(modules, key) {
  return modules.find((m) => m.key === key);
}

/* ── Pitch canvas drawing helpers ──────────────────────────────── */
function drawPitch(ctx, W, H) {
  ctx.fillStyle = "#1a472a";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1.5;
  // Outer boundary
  ctx.strokeRect(4, 4, W - 8, H - 8);
  // Halfway line
  ctx.beginPath(); ctx.moveTo(W / 2, 4); ctx.lineTo(W / 2, H - 4); ctx.stroke();
  // Center circle
  ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.12, 0, Math.PI * 2); ctx.stroke();
  // Center spot
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 3, 0, Math.PI * 2); ctx.fill();
  // Penalty areas (proportional)
  const paW = W * 0.16, paH = H * 0.6;
  ctx.strokeRect(4, (H - paH) / 2, paW, paH);
  ctx.strokeRect(W - 4 - paW, (H - paH) / 2, paW, paH);
  // Goal areas
  const gaW = W * 0.06, gaH = H * 0.32;
  ctx.strokeRect(4, (H - gaH) / 2, gaW, gaH);
  ctx.strokeRect(W - 4 - gaW, (H - gaH) / 2, gaW, gaH);
}

/* ── Team Comparison Bar ──────────────────────────────────────── */
function ComparisonBar({ label, home, away, unit, icon: Icon }) {
  const max = Math.max(home, away, 1);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {Icon && <Icon size={13} className="text-slate-400" />}
          {label}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="w-16 text-right text-xs font-bold tabular-nums text-blue-600 dark:text-blue-400">
          {home}{unit}
        </span>
        <div className="flex flex-1 items-center gap-0.5">
          <div className="flex h-3 flex-1 justify-end overflow-hidden rounded-l-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-l-full bg-blue-500 transition-all" style={{ width: `${(home / max) * 100}%` }} />
          </div>
          <div className="flex h-3 flex-1 overflow-hidden rounded-r-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-r-full bg-red-500 transition-all" style={{ width: `${(away / max) * 100}%` }} />
          </div>
        </div>
        <span className="w-16 text-xs font-bold tabular-nums text-red-600 dark:text-red-400">
          {away}{unit}
        </span>
      </div>
    </div>
  );
}

/* ── Top Speeds Leaderboard ──────────────────────────────────── */
function TopSpeedsBoard({ players }) {
  if (!players?.length) return null;
  const sorted = [...players].sort((a, b) => b.max_speed - a.max_speed).slice(0, 5);
  const peak = sorted[0]?.max_speed || 1;
  return (
    <div className="space-y-2">
      {sorted.map((p, i) => (
        <div key={p.id} className="flex items-center gap-3">
          <span className="w-4 shrink-0 text-center text-xs font-bold text-slate-400 dark:text-slate-500">{i + 1}</span>
          <div className="flex w-32 shrink-0 items-center gap-2 overflow-hidden">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${p.team === 1 ? "bg-blue-500" : "bg-red-500"}`}>
              {p.jersey_number || p.id}
            </span>
            <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-300">
              {p.name || (p.jersey_number ? `#${p.jersey_number}` : `#${p.id}`)}
            </span>
          </div>
          <div className="flex-1">
            <div className="flex h-4 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${p.team === 1 ? "bg-blue-500/70" : "bg-red-500/70"}`}
                style={{ width: `${(p.max_speed / peak) * 100}%` }}
              />
            </div>
          </div>
          <span className="w-16 shrink-0 text-right text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
            {p.max_speed} <span className="text-[10px] font-normal text-slate-400">km/h</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── Side-by-Side Heatmap ────────────────────────────────────── */
function SideBySideHeatmap({ mod }) {
  const ref1 = useRef(null);
  const ref2 = useRef(null);
  const rows = mod.grid_rows || 0;
  const cols = mod.grid_cols || 0;

  const renderHeatmap = useCallback((canvas, grid, teamIdx) => {
    if (!canvas || !grid || !rows || !cols) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    drawPitch(ctx, W, H);
    const cellW = W / cols;
    const cellH = H / rows;
    const colors = teamIdx === 1 ? [59, 130, 246] : [239, 68, 68];
    for (let r = 0; r < rows; r++) {
      const row = grid[r];
      if (!row) continue;
      for (let c = 0; c < cols; c++) {
        const val = row[c] || 0;
        if (val < 0.02) continue;
        const alpha = Math.min(val * 0.85, 0.85);
        ctx.fillStyle = `rgba(${colors[0]},${colors[1]},${colors[2]},${alpha})`;
        ctx.fillRect(c * cellW, r * cellH, cellW + 0.5, cellH + 0.5);
      }
    }
  }, [rows, cols]);

  useEffect(() => {
    renderHeatmap(ref1.current, mod.team_1, 1);
    renderHeatmap(ref2.current, mod.team_2, 2);
  }, [mod, renderHeatmap]);

  if (!rows || !cols) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[{ ref: ref1, label: "Home", color: "blue" }, { ref: ref2, label: "Away", color: "red" }].map(({ ref, label, color }) => (
        <div key={label}>
          <p className={`mb-2 text-center text-xs font-bold uppercase tracking-wider text-${color}-500`}>{label}</p>
          <div className="overflow-hidden rounded-xl border border-slate-200/30 dark:border-slate-700/30" style={{ aspectRatio: "68 / 23.32" }}>
            <canvas ref={ref} width={680} height={233} className="block h-full w-full" />
          </div>
        </div>
      ))}
      {/* Legend */}
      <div className="sm:col-span-2 flex items-center justify-center gap-2 mt-1">
        <span className="text-[10px] text-slate-400">Low</span>
        <div className="flex h-2 w-32 rounded-full overflow-hidden">
          {[0.1, 0.2, 0.35, 0.5, 0.65, 0.8].map((v, i) => (
            <div key={i} className="flex-1" style={{ backgroundColor: `rgba(139,92,246,${v})` }} />
          ))}
        </div>
        <span className="text-[10px] text-slate-400">High</span>
      </div>
    </div>
  );
}

/* ── Trajectory Canvas ───────────────────────────────────────── */
function TrajectoryCanvas({ mod }) {
  const canvasRef = useRef(null);
  const [activeTeam, setActiveTeam] = useState(0); // 0=both, 1, 2

  const players = mod.players || {};
  // Determine pitch bounds from trajectory data
  let maxX = 68, maxY = 23.32;
  Object.values(players).forEach((p) => {
    (p.points || []).forEach((pt) => {
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    });
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    drawPitch(ctx, W, H);

    const scaleX = (x) => (x / maxX) * (W - 8) + 4;
    const scaleY = (y) => (y / maxY) * (H - 8) + 4;

    Object.entries(players).forEach(([pid, pdata]) => {
      if (activeTeam !== 0 && pdata.team !== activeTeam) return;
      const pts = pdata.points || [];
      if (pts.length < 2) return;

      const isTeam1 = pdata.team === 1;
      ctx.strokeStyle = isTeam1 ? "rgba(59,130,246,0.45)" : "rgba(239,68,68,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(scaleX(pts[0].x), scaleY(pts[0].y));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(scaleX(pts[i].x), scaleY(pts[i].y));
      }
      ctx.stroke();

      // End dot
      const last = pts[pts.length - 1];
      ctx.fillStyle = isTeam1 ? "rgba(59,130,246,0.8)" : "rgba(239,68,68,0.8)";
      ctx.beginPath();
      ctx.arc(scaleX(last.x), scaleY(last.y), 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }, [players, activeTeam, maxX, maxY]);

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        {[{ v: 0, label: "All" }, { v: 1, label: "Home" }, { v: 2, label: "Away" }].map(({ v, label }) => (
          <button
            key={v}
            onClick={() => setActiveTeam(v)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTeam === v
                ? "bg-violet-500 text-white shadow-sm"
                : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200/30 dark:border-slate-700/30" style={{ aspectRatio: "68 / 23.32" }}>
        <canvas ref={canvasRef} width={680} height={233} className="block h-full w-full" />
      </div>
    </div>
  );
}

/* ── Player Stats Table ──────────────────────────────────────── */
function PlayerStatsTable({ mod }) {
  const [sortKey, setSortKey] = useState("max_speed");
  const [sortAsc, setSortAsc] = useState(false);
  const players = mod.players || [];

  const handleSort = (key) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(false); }
  };

  const sorted = [...players].sort((a, b) => {
    const va = a[sortKey] ?? 0, vb = b[sortKey] ?? 0;
    return sortAsc ? va - vb : vb - va;
  });

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return null;
    return sortAsc ? <ChevronUp size={10} className="inline ml-0.5" /> : <ChevronDown size={10} className="inline ml-0.5" />;
  };

  const thCls = "pb-2 pr-3 text-right cursor-pointer hover:text-slate-600 dark:hover:text-slate-300 select-none";

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200/30 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-700/30 dark:text-slate-500">
            <th className="pb-2 pr-3">Player</th>
            <th className="pb-2 pr-3">Team</th>
            {mod.has_movement_data && (
              <>
                <th className={thCls} onClick={() => handleSort("total_distance")}>Distance<SortIcon col="total_distance" /></th>
                <th className={thCls} onClick={() => handleSort("avg_speed")}>Avg Speed<SortIcon col="avg_speed" /></th>
                <th className={thCls} onClick={() => handleSort("max_speed")}>Top Speed<SortIcon col="max_speed" /></th>
                <th className={thCls} onClick={() => handleSort("sprints")}>Sprints<SortIcon col="sprints" /></th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/50 dark:divide-slate-800/30">
          {sorted.map((p) => (
            <tr key={p.id} className="text-slate-700 dark:text-slate-300">
              <td className="py-2 pr-3">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${p.team === 1 ? "bg-blue-500" : "bg-red-500"}`}>
                    {p.jersey_number || p.id}
                  </span>
                  {p.name && <span className="text-xs font-medium">{p.name}</span>}
                </div>
              </td>
              <td className="py-2 pr-3 text-[10px] font-medium text-slate-400">{p.team === 1 ? "Home" : "Away"}</td>
              {mod.has_movement_data && (
                <>
                  <td className="py-2 pr-3 text-right tabular-nums">{p.total_distance}m</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{p.avg_speed} km/h</td>
                  <td className="py-2 pr-3 text-right tabular-nums font-semibold">{p.max_speed} km/h</td>
                  <td className="py-2 text-right tabular-nums">{p.sprints}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Section Card wrapper ────────────────────────────────────── */
function Section({ title, icon: Icon, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={GLASS + " overflow-hidden"}>
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50/30 dark:hover:bg-slate-800/30"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 dark:bg-violet-500/15">
          <Icon size={18} className="text-violet-500 dark:text-violet-400" />
        </div>
        <h3 className="flex-1 text-sm font-semibold text-slate-800 dark:text-white">{title}</h3>
        {open ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
      </button>
      {open && <div className="border-t border-slate-200/30 px-5 py-4 dark:border-slate-700/30">{children}</div>}
    </div>
  );
}

/* ── Main Page Component ─────────────────────────────────────── */
export default function PublicAIAnalysis() {
  const { id } = useParams();
  const { orgSlug } = usePublicOrg();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!orgSlug) return;
    setLoading(true);
    getPublicMatch(orgSlug, id)
      .then(({ data }) => setMatch(data))
      .catch(() => setError("Match not found or not public."))
      .finally(() => setLoading(false));
  }, [orgSlug, id]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-600 border-t-transparent" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">{error || "Not found"}</p>
        <Link to={`/${orgSlug}`} className="mt-3 inline-block text-sm font-semibold text-blue-600 hover:text-blue-500">← Back to home</Link>
      </div>
    );
  }

  const analysis = match.ai_analysis;
  if (!analysis || !analysis.modules?.length) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <Sparkles size={24} className="mx-auto mb-3 text-slate-300" />
        <p className="text-sm text-slate-500 dark:text-slate-400">No AI analysis available for this match.</p>
        <Link to={`/${orgSlug}/matches/${id}`} className="mt-3 inline-block text-sm font-semibold text-blue-600 hover:text-blue-500">← Back to match</Link>
      </div>
    );
  }

  const modules = analysis.modules;
  const videoMod = getModule(modules, "annotated_video");
  const playersMod = getModule(modules, "players");
  const ballMod = getModule(modules, "ball_control");
  const heatmapMod = getModule(modules, "team_heatmaps");
  const trajMod = getModule(modules, "trajectories");
  const summaryMod = getModule(modules, "team_summary");
  const foulMod = getModule(modules, "foul_review");

  const homeTeam = match.home_team || {};
  const awayTeam = match.away_team || {};

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      {/* ── Back link ── */}
      <Link
        to={`/${orgSlug}/matches/${id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
      >
        <ArrowLeft size={14} /> Back to match
      </Link>

      {/* ── Hero Header ── */}
      <div className={GLASS + " overflow-hidden"}>
        <div className="flex flex-col items-center gap-4 px-6 py-6 sm:flex-row sm:justify-between">
          {/* Teams */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <PublicTeamLogo team={homeTeam} size={36} />
              <span className="text-sm font-bold text-slate-800 dark:text-white">{homeTeam.name || "Home"}</span>
            </div>
            <span className="text-lg font-bold text-slate-300 dark:text-slate-600">vs</span>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-800 dark:text-white">{awayTeam.name || "Away"}</span>
              <PublicTeamLogo team={awayTeam} size={36} />
            </div>
          </div>
          {/* Title + Badge */}
          <div className="flex items-center gap-3">
            <div className="text-right">
              <h1 className="text-lg font-bold text-slate-800 dark:text-white">AI Analysis</h1>
              {match.title && <p className="text-xs text-slate-400 dark:text-slate-500">{match.title}</p>}
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10">
              <Sparkles size={20} className="text-violet-500" />
            </div>
          </div>
        </div>
        {analysis.completed_at && (
          <div className="border-t border-slate-200/30 px-6 py-2 text-[11px] text-slate-400 dark:border-slate-700/30 dark:text-slate-500">
            Analyzed {new Date(analysis.completed_at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}
          </div>
        )}
      </div>

      {/* ── Annotated Video ── */}
      {videoMod && (
        <Section title="Annotated Video" icon={Play} defaultOpen={true}>
          <video
            src={videoMod.video_url}
            poster={videoMod.poster_url || undefined}
            controls
            className="w-full rounded-lg"
          />
        </Section>
      )}

      {/* ── Team Comparison ── */}
      {summaryMod && (
        <Section title="Team Comparison" icon={BarChart3} defaultOpen={true}>
          <div className="space-y-4">
            {/* Team headers */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PublicTeamLogo team={homeTeam} size={24} />
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400">Home</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-red-600 dark:text-red-400">Away</span>
                <PublicTeamLogo team={awayTeam} size={24} />
              </div>
            </div>

            {/* Bars */}
            <ComparisonBar
              label="Total Distance"
              home={summaryMod.team_1.total_distance}
              away={summaryMod.team_2.total_distance}
              unit="m"
              icon={RouteIcon}
            />
            <ComparisonBar
              label="Avg Speed"
              home={summaryMod.team_1.avg_speed}
              away={summaryMod.team_2.avg_speed}
              unit=" km/h"
              icon={Zap}
            />
            <ComparisonBar
              label="Total Sprints"
              home={summaryMod.team_1.total_sprints}
              away={summaryMod.team_2.total_sprints}
              unit=""
              icon={Flame}
            />

            {/* Possession */}
            {ballMod && (
              <ComparisonBar
                label="Possession"
                home={ballMod.team_1}
                away={ballMod.team_2}
                unit="%"
                icon={PieChart}
              />
            )}

            {/* Top speed highlight */}
            {summaryMod.top_speed_player && (
              <div className="mt-2 flex items-center gap-3 rounded-xl bg-amber-50/80 px-4 py-3 dark:bg-amber-900/15">
                <Trophy size={16} className="text-amber-500" />
                <div className="text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Fastest Player:</span>
                  <span className={`ml-2 inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white ${summaryMod.top_speed_player.team === 1 ? "bg-blue-500" : "bg-red-500"}`}>
                    {summaryMod.top_speed_player.id}
                  </span>
                  <span className="ml-1.5 font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {summaryMod.top_speed_player.max_speed} km/h
                  </span>
                </div>
              </div>
            )}
          </div>
        </Section>
      )}

      {/* ── Top Speeds Leaderboard ── */}
      {playersMod?.has_movement_data && playersMod.players?.length > 0 && (
        <Section title="Top Speeds" icon={Zap} defaultOpen={true}>
          <TopSpeedsBoard players={playersMod.players} />
        </Section>
      )}

      {/* ── Ball Control ── */}
      {ballMod && (
        <Section title="Ball Control" icon={PieChart} defaultOpen={true}>
          <div className="space-y-3">
            <div className="flex items-center gap-2 justify-between mb-1">
              <div className="flex items-center gap-2">
                <PublicTeamLogo team={homeTeam} size={20} />
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{homeTeam.name || "Home"}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-red-600 dark:text-red-400">{awayTeam.name || "Away"}</span>
                <PublicTeamLogo team={awayTeam} size={20} />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-2xl font-black tabular-nums text-blue-600 dark:text-blue-400">{ballMod.team_1}%</span>
              <div className="flex-1 h-5 rounded-full overflow-hidden bg-slate-200/60 dark:bg-slate-700/60 flex">
                <div className="h-full bg-blue-500 transition-all" style={{ width: `${(ballMod.team_1 / Math.max(ballMod.team_1 + ballMod.team_2, 1)) * 100}%` }} />
                <div className="h-full bg-red-500 flex-1" />
              </div>
              <span className="text-2xl font-black tabular-nums text-red-600 dark:text-red-400">{ballMod.team_2}%</span>
            </div>
          </div>
        </Section>
      )}

      {/* ── Team Heatmaps ── */}
      {heatmapMod && (
        <Section title="Team Heatmaps" icon={Flame} defaultOpen={true}>
          <SideBySideHeatmap mod={heatmapMod} />
        </Section>
      )}

      {/* ── Player Trajectories ── */}
      {trajMod && (
        <Section title="Player Trajectories" icon={RouteIcon} defaultOpen={true}>
          <TrajectoryCanvas mod={trajMod} />
        </Section>
      )}

      {/* ── Player Stats Table ── */}
      {playersMod && playersMod.players?.length > 0 && (
        <Section title="Player Stats" icon={Users} defaultOpen={false}>
          <PlayerStatsTable mod={playersMod} />
        </Section>
      )}

      {/* ── Foul Review ── */}
      {foulMod && (
        <Section title="Foul Review" icon={ShieldCheck} defaultOpen={true}>
          <div className="flex items-center gap-6">
            <div className="text-center">
              <p className="text-3xl font-black text-slate-800 dark:text-white tabular-nums">{foulMod.total_candidates || 0}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">Candidates</p>
            </div>
            <div className="h-10 w-px bg-slate-200 dark:bg-slate-700" />
            <div className="text-center">
              <p className="text-3xl font-black text-red-600 dark:text-red-400 tabular-nums">{foulMod.confirmed_fouls || 0}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">Confirmed Fouls</p>
            </div>
          </div>
        </Section>
      )}

      {/* ── Footer ── */}
      <div className="pb-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
        AI analysis powered by FoulPraisal · {match.organization_name || ""}
      </div>
    </div>
  );
}
