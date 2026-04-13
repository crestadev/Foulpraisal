/**
 * LiveControlPage — Referee lands here after clicking an assigned fixture.
 *
 * Flow:  Fixture Summary → Continue → Source Selection → Live → Post-Live Review
 *
 * This page:
 *   1. Loads the fixture details
 *   2. Checks for any existing session linked to this fixture
 *   3. Shows fixture summary with "Continue to Live" button
 *   4. On Continue: creates a session (or resumes existing) → navigates to LiveSessionPage
 */
import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Radio, Trophy, MapPin, Calendar, Clock, Users, Shield,
  ChevronRight, Loader2, AlertCircle, Play, ArrowLeft,
  CheckCircle2, Swords,
} from "lucide-react";
import { getMatch } from "../../api/matches";
import * as liveApi from "../../api/live";
import { PageContainer } from "../../components/ui";
import useAccess from "../../hooks/useAccess";

export default function LiveControlPage() {
  const { matchId } = useParams();
  const navigate = useNavigate();
  const { roleName } = useAccess();

  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [existingSession, setExistingSession] = useState(null);

  // Load fixture + check for existing sessions
  const loadData = useCallback(async () => {
    try {
      const { data: matchData } = await getMatch(matchId);
      setMatch(matchData);

      // Check if there's an existing session for this match
      const { data: sessions } = await liveApi.getSessions();
      const linked = sessions.find(
        (s) => s.match === Number(matchId) && !["failed"].includes(s.status)
      );
      if (linked) setExistingSession(linked);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load fixture.");
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => { loadData(); }, [loadData]);

  // Continue → create session or resume existing
  const handleContinue = async () => {
    // If active/created session exists, go directly to it
    if (existingSession) {
      navigate(`/app/live-mode/session/${existingSession.id}`, {
        state: { matchId: Number(matchId) },
      });
      return;
    }

    // Create new session linked to this fixture
    setCreating(true);
    setError(null);
    try {
      const sessionName = match?.title || `Live Session — Match #${matchId}`;
      const { data } = await liveApi.createSession({ name: sessionName, visibility: "private" });

      // Auto-assign teams from fixture so the session skips team setup
      const ta = match?.team_assignments || [];
      const homeTeamId = ta.find((a) => a.slot === 1)?.team;
      const awayTeamId = ta.find((a) => a.slot === 2)?.team;
      if (homeTeamId && awayTeamId) {
        try {
          await liveApi.setupTeams(data.id, {
            home_team_id: homeTeamId,
            away_team_id: awayTeamId,
          });
        } catch {
          // Non-fatal: team setup can still be done in session page
        }
      }

      navigate(`/app/live-mode/session/${data.id}`, {
        state: { matchId: Number(matchId) },
      });
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to create session.");
      setCreating(false);
    }
  };

  // ── Loading ──
  if (loading) {
    return (
      <PageContainer>
        <div className="flex justify-center py-32">
          <Loader2 size={32} className="animate-spin text-blue-500" />
        </div>
      </PageContainer>
    );
  }

  // ── Error / not found ──
  if (error && !match) {
    return (
      <PageContainer>
        <div className="mx-auto max-w-lg py-20 text-center">
          <AlertCircle size={40} className="mx-auto mb-3 text-red-400" />
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <button onClick={() => navigate(-1)} className="mt-4 btn-secondary text-sm">
            <ArrowLeft size={14} /> Go Back
          </button>
        </div>
      </PageContainer>
    );
  }

  const ta = match.team_assignments || [];
  const t1 = ta.find((a) => a.slot === 1);
  const t2 = ta.find((a) => a.slot === 2);
  const team1 = t1?.team_name || match.team_1_name || "Home Team";
  const team2 = t2?.team_name || match.team_2_name || "Away Team";
  const team1Logo = t1?.team_logo_url;
  const team2Logo = t2?.team_logo_url;

  const kickoff = match.scheduled_kickoff
    ? new Date(match.scheduled_kickoff).toLocaleString(undefined, {
        weekday: "short", month: "short", day: "numeric",
        hour: "2-digit", minute: "2-digit",
      })
    : null;

  const isActiveSession = existingSession && ["running", "stream_ready"].includes(existingSession.status);
  const isCreatedSession = existingSession && existingSession.status === "created";
  const isStoppedSession = existingSession && existingSession.status === "stopped";
  const backPath = roleName === "referee" ? "/app/my-matches" : "/app/matches";

  return (
    <PageContainer>
      <div className="mx-auto max-w-2xl py-6">
        {/* Back */}
        <button
          onClick={() => navigate(backPath)}
          className="mb-5 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition"
        >
          <ArrowLeft size={15} /> {roleName === "referee" ? "Back to Assigned Fixtures" : "Back to Matches"}
        </button>

        {/* ── Header ── */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800 overflow-hidden">
          {/* Fixture title banner */}
          <div className="border-b border-slate-100 dark:border-slate-700/50 px-6 py-4">
            <div className="flex items-center gap-2 mb-1">
              <Radio size={16} className="text-blue-500" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Live Control</span>
            </div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">{match.title || "Fixture"}</h1>
          </div>

          {/* ── Teams ── */}
          <div className="px-6 py-5">
            <div className="flex items-center justify-center gap-6">
              {/* Home */}
              <div className="flex flex-col items-center gap-2 min-w-[90px]">
                {team1Logo ? (
                  <img src={team1Logo} alt={team1} className="h-14 w-14 rounded-xl border border-slate-200 object-cover dark:border-slate-600" />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-700">
                    <Shield size={24} className="text-slate-400" />
                  </div>
                )}
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 text-center">{team1}</p>
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Home</span>
              </div>

              {/* VS */}
              <div className="flex flex-col items-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-700">
                  <Swords size={18} className="text-slate-400" />
                </div>
              </div>

              {/* Away */}
              <div className="flex flex-col items-center gap-2 min-w-[90px]">
                {team2Logo ? (
                  <img src={team2Logo} alt={team2} className="h-14 w-14 rounded-xl border border-slate-200 object-cover dark:border-slate-600" />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-700">
                    <Shield size={24} className="text-slate-400" />
                  </div>
                )}
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 text-center">{team2}</p>
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Away</span>
              </div>
            </div>
          </div>

          {/* ── Fixture Details ── */}
          <div className="border-t border-slate-100 dark:border-slate-700/50 px-6 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {match.competition && (
                <DetailRow icon={Trophy} label="Competition" value={match.competition} />
              )}
              {match.stage && (
                <DetailRow icon={Trophy} label="Stage" value={match.stage} />
              )}
              {kickoff && (
                <DetailRow icon={Calendar} label="Kickoff" value={kickoff} />
              )}
              {match.venue && (
                <DetailRow icon={MapPin} label="Venue" value={match.venue} />
              )}
              <DetailRow
                icon={Radio}
                label="Source Type"
                value={match.planned_source === "live" ? "Live Session" : match.planned_source === "upload" ? "Video Upload" : "Undecided"}
              />
              <DetailRow
                icon={Clock}
                label="Status"
                value={(match.status || "draft").replace(/_/g, " ")}
              />
            </div>
            {match.notes && (
              <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-900/50 px-3 py-2">
                <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-0.5">Notes</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{match.notes}</p>
              </div>
            )}
          </div>

          {/* ── Existing Session Notice ── */}
          {existingSession && (
            <div className={`mx-6 mb-4 rounded-lg border px-4 py-3 ${
              isActiveSession
                ? "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20"
                : isStoppedSession
                ? "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/20"
                : "border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-900/20"
            }`}>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {isActiveSession && "A live session is currently running for this fixture."}
                {isCreatedSession && "A session has been created for this fixture but hasn't started yet."}
                {isStoppedSession && "A completed session exists for this fixture."}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Session: {existingSession.name || `#${existingSession.id}`}
              </p>
            </div>
          )}

          {/* ── Error ── */}
          {error && (
            <div className="mx-6 mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {/* ── Action Button ── */}
          <div className="border-t border-slate-100 dark:border-slate-700/50 px-6 py-4">
            <button
              onClick={handleContinue}
              disabled={creating}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {creating ? (
                <><Loader2 size={16} className="animate-spin" /> Creating Session…</>
              ) : isActiveSession ? (
                <><Play size={16} /> Resume Live Session</>
              ) : isStoppedSession ? (
                <><CheckCircle2 size={16} /> Review Session</>
              ) : isCreatedSession ? (
                <><ChevronRight size={16} /> Continue Setup</>
              ) : (
                <><Radio size={16} /> Continue to Live</>
              )}
            </button>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}

function DetailRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-2">
      <Icon size={14} className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500" />
      <div>
        <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</p>
        <p className="text-sm text-slate-700 dark:text-slate-200 capitalize">{value}</p>
      </div>
    </div>
  );
}
