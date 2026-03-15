import { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { getMatch } from "../api/matches";
import { getMatchAnalyses } from "../api/analysis";
import { ArrowLeft, Loader2, AlertTriangle, BarChart3, Crosshair, Shield } from "lucide-react";
import Header from "../components/layout/Header";
import { SummaryCards, PitchMap, TrajectoryMap, TeamHeatmap } from "../components/analytics";
import { PlayerTable } from "../components/analytics";
import { PageContainer, SectionCard } from "../components/ui";
import {
  BallControlPieChart,
  TeamComparisonBarChart,
  SpeedDistanceScatter,
  LeaderboardBarChart,
} from "../components/charts";

export default function MatchAnalytics() {
  const { id } = useParams();
  const [match, setMatch] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: matchData } = await getMatch(id);
      setMatch(matchData);

      const { data: jobs } = await getMatchAnalyses(id);
      const list = jobs.results || jobs;
      const completed = list.find((j) => j.status === "completed");

      if (completed?.analytics) {
        setAnalytics(completed.analytics);
      } else {
        setError("No completed analysis found for this match.");
      }
    } catch {
      setError("Failed to load analytics data.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <>
        <Header title="Analytics" />
        <div className="flex justify-center py-20">
          <Loader2 size={32} className="animate-spin text-blue-600" />
        </div>
      </>
    );
  }

  return (
    <>
      <Header title={match ? `${match.title} — Analytics` : "Analytics"} />
      <PageContainer className="space-y-6">
        {/* Back link */}
        <Link
          to={`/matches/${id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          <ArrowLeft size={16} />
          Back to match
        </Link>

        {/* Error state */}
        {error && (
          <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
            <AlertTriangle size={20} className="text-amber-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-800">{error}</p>
              <p className="mt-1 text-xs text-amber-600">
                Run an analysis from the{" "}
                <Link to={`/matches/${id}`} className="underline">
                  match page
                </Link>{" "}
                first.
              </p>
            </div>
          </div>
        )}

        {/* Analytics content */}
        {analytics && (
          <>
            {/* Page header */}
            <SectionCard bodyClassName="py-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100">
                <BarChart3 size={20} className="text-blue-600" />
                </div>
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-800">Match Analytics</h2>
                  <p className="text-sm text-slate-500">
                    {match?.title ? `${match.title} — ` : ""}Full analysis breakdown
                  </p>
                </div>
              </div>
            </SectionCard>

            {/* Analysis quality summary + calibration CTA */}
            <AnalysisQualityCard analytics={analytics} matchId={id} />

            {/* Summary cards */}
            {analytics.summary && <SummaryCards summary={analytics.summary} />}

            {/* Charts row 1: Ball Control + Team Comparison */}
            <div className="grid gap-4 lg:grid-cols-2">
              <BallControlPieChart ballControl={analytics.ball_control} />
              <TeamComparisonBarChart teamComparison={analytics.team_comparison} hasMovementData={analytics.has_movement_data} />
            </div>

            {/* Chart row 2: Speed vs Distance scatter (only with calibration) */}
            {analytics.has_movement_data && (
              <SpeedDistanceScatter players={analytics.players} />
            )}

            {/* Chart row 3: Leaderboard bar charts (only with calibration) */}
            {analytics.has_movement_data && (
              <LeaderboardBarChart leaderboards={analytics.leaderboards} />
            )}

            {/* Pitch map (only with calibrated position data) */}
            {analytics.pitch_positions && analytics.pitch_positions.length > 0 && (
              <PitchMap
                pitchPositions={analytics.pitch_positions}
                pitchDimensions={analytics.pitch_dimensions}
                calibrationStatus={analytics.calibration_status}
                calibrationWarnings={analytics.calibration_warnings}
                calibrationPointCount={analytics.calibration_point_count}
                calibrationQuality={analytics.calibration_quality}
                calibrationAvgError={analytics.calibration_avg_error}
                calibrationMaxError={analytics.calibration_max_error}
              />
            )}

            {/* Player trajectory trails */}
            {analytics.trajectories && (
              <TrajectoryMap
                trajectories={analytics.trajectories}
                pitchDimensions={analytics.pitch_dimensions}
                calibrationStatus={analytics.calibration_status}
              />
            )}

            {/* Team density heatmaps */}
            {analytics.team_heatmaps && (
              <TeamHeatmap
                teamHeatmaps={analytics.team_heatmaps}
                pitchDimensions={analytics.pitch_dimensions}
                calibrationStatus={analytics.calibration_status}
              />
            )}

            {/* Player table */}
            {analytics.players && analytics.players.length > 0 && (
              <PlayerTable players={analytics.players} hasMovementData={analytics.has_movement_data} />
            )}
          </>
        )}
      </PageContainer>
    </>
  );
}

/* ─── Analysis Quality Card ─── */

function AnalysisQualityCard({ analytics, matchId }) {
  const a = analytics;
  const isCalibrated = a.calibration_status === "calibrated";
  const hasMovement = a.has_movement_data;

  // Compute projection stats from pitch_positions diagnostics
  let projectedCount = 0;
  let totalTracked = 0;
  if (a.pitch_positions && Array.isArray(a.pitch_positions)) {
    for (const snap of a.pitch_positions) {
      if (snap.diag) {
        projectedCount += snap.diag.projected_ok || 0;
        totalTracked += snap.diag.total_tracked || 0;
      }
    }
  }
  const avgProjected = a.pitch_positions?.length
    ? Math.round(projectedCount / a.pitch_positions.length)
    : 0;
  const avgTracked = a.pitch_positions?.length
    ? Math.round(totalTracked / a.pitch_positions.length)
    : 0;

  const qualityColor = {
    excellent: "text-green-700 bg-green-50 border-green-200",
    good: "text-green-700 bg-green-50 border-green-200",
    weak: "text-amber-700 bg-amber-50 border-amber-200",
    invalid: "text-red-700 bg-red-50 border-red-200",
  };

  const calQual = a.calibration_quality;
  const cardBorder = isCalibrated && calQual
    ? qualityColor[calQual] || "text-slate-700 bg-slate-50 border-slate-200"
    : "text-slate-700 bg-slate-50 border-slate-200";

  return (
    <div className={`rounded-xl border p-4 ${cardBorder}`}>
      <div className="flex items-center gap-2 mb-3">
        <Shield size={16} />
        <h3 className="text-sm font-semibold">Analysis Quality</h3>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
        <QualityItem
          label="Tracking"
          value={a.summary?.total_players > 0 ? `${a.summary.total_players} players` : "No players"}
          ok={a.summary?.total_players > 0}
        />
        <QualityItem
          label="Teams"
          value={
            [a.summary?.team_1_count > 0, a.summary?.team_2_count > 0].filter(Boolean).length === 2
              ? "2 teams detected"
              : [a.summary?.team_1_count > 0, a.summary?.team_2_count > 0].filter(Boolean).length === 1
              ? "1 team detected"
              : "No teams"
          }
          ok={[a.summary?.team_1_count > 0, a.summary?.team_2_count > 0].filter(Boolean).length >= 1}
        />
        <QualityItem
          label="Calibration"
          value={
            isCalibrated
              ? `${calQual || "active"}${a.calibration_point_count ? ` (${a.calibration_point_count} pts)` : ""}`
              : "Not calibrated"
          }
          ok={isCalibrated}
        />
        <QualityItem
          label="Projection"
          value={
            isCalibrated && avgTracked > 0
              ? `${avgProjected}/${avgTracked} per frame`
              : "Unavailable"
          }
          ok={isCalibrated && avgProjected > 0}
        />
        <QualityItem
          label="Movement metrics"
          value={hasMovement ? "Available" : "Unavailable"}
          ok={hasMovement}
        />
        <QualityItem
          label="Ball control"
          value={
            a.ball_control
              ? `T1 ${a.ball_control.team_1?.toFixed(0) ?? 0}% / T2 ${a.ball_control.team_2?.toFixed(0) ?? 0}%`
              : "Unavailable"
          }
          ok={a.ball_control && (a.ball_control.team_1 > 0 || a.ball_control.team_2 > 0)}
        />
        {isCalibrated && a.calibration_avg_error != null && (
          <QualityItem
            label="Reprojection error"
            value={`${a.calibration_avg_error.toFixed(1)}m avg`}
            ok={a.calibration_avg_error < 3}
          />
        )}
        <QualityItem
          label="Trajectories"
          value={a.trajectories ? `${Object.keys(a.trajectories.players || {}).length} players` : "Unavailable"}
          ok={!!a.trajectories}
        />
      </div>
      {!isCalibrated && (
        <div className="mt-3 flex items-center gap-2 pt-3 border-t border-current/10">
          <Crosshair size={14} />
          <span className="text-xs">
            <Link to={`/matches/${matchId}/calibrate`} className="font-semibold underline hover:no-underline">
              Calibrate the pitch
            </Link>
            {" "}to unlock movement metrics, trajectories, and heatmaps.
          </span>
        </div>
      )}
    </div>
  );
}

function QualityItem({ label, value, ok }) {
  return (
    <div className="flex items-start gap-1.5">
      <span className={`mt-0.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${ok ? "bg-green-500" : "bg-slate-300"}`} />
      <div>
        <div className="font-medium text-current/70">{label}</div>
        <div className="font-semibold">{value}</div>
      </div>
    </div>
  );
}
