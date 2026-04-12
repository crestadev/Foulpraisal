/**
 * PostLiveReviewView — shown after session stops.
 *
 * Layout (top-to-bottom):
 *   1. Header — title, subtitle, action buttons row
 *   2. Match Record (left) + Session Info (right) — side-by-side cards
 *   3. Match Events — timeline list of all events
 *   4. Video Player (left) + Foul Incidents sidebar (right)
 */
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft, Monitor, Camera, Video, FileVideo, Wifi, Trash2,
  Eye, Flag, Clock, Calendar, AlertTriangle,
} from "lucide-react";
import FullSessionPlayer from "./FullSessionPlayer";
import IncidentList from "./IncidentList";
import IncidentReviewModal from "./IncidentReviewModal";
import EventActionModal from "./EventActionModal";
import EventTimelineBar from "./EventTimelineBar";
import MatchEventsList from "./MatchEventsList";
import DeleteSessionDialog from "./DeleteSessionDialog";

import { SOURCE_TYPES, getSourceLabel } from "../../utils/live/sourceConfig";
import { formatDuration, formatDateShort as formatDate } from "../../utils/live/formatters";
import * as liveApi from "../../api/live";
import useAuth from "../../hooks/useAuth";

const SOURCE_ICONS = {
  [SOURCE_TYPES.SCREEN]: Monitor,
  [SOURCE_TYPES.CAMERA]: Camera,
  [SOURCE_TYPES.VIRTUAL_CAMERA]: Video,
  [SOURCE_TYPES.FILE_LIVE]: FileVideo,
  [SOURCE_TYPES.RTSP]: Wifi,
};

/* ── Helpers ──────────────────────────────────────────────────────────── */

function sessionDuration(session) {
  if (session?.full_recording_duration_seconds) return session.full_recording_duration_seconds;
  if (session?.started_at && session?.ended_at) {
    return (new Date(session.ended_at) - new Date(session.started_at)) / 1000;
  }
  return null;
}

/* ── Match Record Card ────────────────────────────────────────────────── */

function MatchRecordCard({ session, events }) {
  const home = session?.home_team_detail;
  const away = session?.away_team_detail;
  const homeName = home?.short_name?.toUpperCase() || home?.name?.slice(0, 3)?.toUpperCase() || "HOME";
  const awayName = away?.short_name?.toUpperCase() || away?.name?.slice(0, 3)?.toUpperCase() || "AWAY";
  const homeColor = home?.color || home?.primary_color || "#3B82F6";
  const awayColor = away?.color || away?.primary_color || "#22C55E";

  const stats = useMemo(() => {
    const s = { home_goals: 0, away_goals: 0, home_yc: 0, away_yc: 0, home_rc: 0, away_rc: 0, home_sub: 0, away_sub: 0 };
    (events || []).forEach((e) => {
      const side = e.team === home?.id ? "home" : e.team === away?.id ? "away" : null;
      if (!side) return;
      if (e.event_type === "goal") s[`${side}_goals`]++;
      if (e.event_type === "yellow_card") s[`${side}_yc`]++;
      if (e.event_type === "red_card") s[`${side}_rc`]++;
      if (e.event_type === "substitution") s[`${side}_sub`]++;
    });
    return s;
  }, [events, home?.id, away?.id]);

  const matchPhase = useMemo(() => {
    const types = (events || []).map((e) => e.event_type);
    if (types.includes("full_time")) return "FULL TIME";
    if (types.includes("half_time")) return "HALF TIME";
    if (types.includes("kick_off")) return "FIRST HALF";
    return "PRE-MATCH";
  }, [events]);

  return (
    <div className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-700">
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Match Record</span>
        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase">{matchPhase}</span>
      </div>

      {/* Scoreline */}
      <div className="flex items-center justify-center gap-5 py-5">
        <div className="flex items-center gap-2.5">
          {home?.logo_url ? (
            <img src={home.logo_url} alt={homeName} className="w-7 h-7 rounded-full object-cover shrink-0 bg-white" />
          ) : (
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
              style={{ backgroundColor: homeColor }}
            >
              {homeName.charAt(0)}
            </span>
          )}
          <span className="text-sm font-bold text-slate-800 dark:text-slate-200 tracking-wide">{homeName}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">{stats.home_goals}</span>
          <span className="text-lg text-slate-400 font-bold">:</span>
          <span className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">{stats.away_goals}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-bold text-slate-800 dark:text-slate-200 tracking-wide">{awayName}</span>
          {away?.logo_url ? (
            <img src={away.logo_url} alt={awayName} className="w-7 h-7 rounded-full object-cover shrink-0 bg-white" />
          ) : (
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
              style={{ backgroundColor: awayColor }}
            >
              {awayName.charAt(0)}
            </span>
          )}
        </div>
      </div>

      {/* Match Result Banner */}
      {matchPhase === "FULL TIME" && (
        <div className="mx-5 mb-3 rounded-lg px-3 py-2 text-center">
          {stats.home_goals > stats.away_goals ? (
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              🏆 {home?.name || homeName} wins!
            </p>
          ) : stats.away_goals > stats.home_goals ? (
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              🏆 {away?.name || awayName} wins!
            </p>
          ) : (
            <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
              🤝 Match drawn
            </p>
          )}
        </div>
      )}

      {/* Stat grid */}
      <div className="grid grid-cols-[1fr_auto_1fr] gap-x-6 gap-y-2 px-5 pb-5 text-xs">
        {/* Row: Yellow Cards | Red Cards */}
        <div className="flex items-center gap-2 justify-between">
          <span className="text-[10px]">🟨</span>
          <span className="text-slate-500 dark:text-slate-400">Yellow Cards</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 ml-auto tabular-nums">{stats.home_yc}</span>
          <span className="text-slate-400 dark:text-slate-500 mx-1">:</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{stats.away_yc}</span>
        </div>
        <div className="w-px bg-slate-200 dark:bg-slate-700" />
        <div className="flex items-center gap-2 justify-between">
          <span className="text-[10px]">🟥</span>
          <span className="text-slate-500 dark:text-slate-400">Red Cards</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 ml-auto tabular-nums">{stats.home_rc}</span>
          <span className="text-slate-400 dark:text-slate-500 mx-1">:</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{stats.away_rc}</span>
        </div>

        {/* Row: Substitutions | Goals */}
        <div className="flex items-center gap-2 justify-between">
          <span className="text-[10px]">🔄</span>
          <span className="text-slate-500 dark:text-slate-400">Substitutions</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 ml-auto tabular-nums">{stats.home_sub}</span>
          <span className="text-slate-400 dark:text-slate-500 mx-1">:</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{stats.away_sub}</span>
        </div>
        <div className="w-px bg-slate-200 dark:bg-slate-700" />
        <div className="flex items-center gap-2 justify-between">
          <span className="text-[10px]">⚽</span>
          <span className="text-slate-500 dark:text-slate-400">Goals</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 ml-auto tabular-nums">{stats.home_goals}</span>
          <span className="text-slate-400 dark:text-slate-500 mx-1">:</span>
          <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{stats.away_goals}</span>
        </div>
      </div>
    </div>
  );
}

/* ── Session Info Card ────────────────────────────────────────────────── */

function SessionInfoCard({ session, incidentCount }) {
  const SrcIcon = SOURCE_ICONS[session?.source_type] || Monitor;
  return (
    <div className="w-80 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-700">
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Session Info</span>
      </div>
      <div className="px-5 py-4 space-y-3 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <SrcIcon size={13} className="text-slate-400" />
          <span>{session?.source_type?.replace(/_/g, " ")} — {getSourceLabel(session?.source_type)}</span>
        </div>
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Clock size={13} className="text-slate-400" />
          <span>{formatDuration(sessionDuration(session))}</span>
        </div>
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Calendar size={13} className="text-slate-400" />
          <span>{formatDate(session?.started_at)}</span>
        </div>
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <AlertTriangle size={13} className="text-slate-400" />
          <span>{incidentCount} incident{incidentCount !== 1 ? "s" : ""}</span>
        </div>
      </div>
    </div>
  );
}

/* ── Main Component ──────────────────────────────────────────────────── */

export default function PostLiveReviewView({
  session,
  incidents,
  events = [],
  onRefresh,
  onDeleteSession,
  onEventCreated,
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isReferee = user?.role_name === "referee";
  const canDelete =
    !isReferee && (
    user?.role_name === "org_admin" ||
    user?.role_name === "system_owner" ||
    String(session?.created_by) === String(user?.id));
  const canViewMatchRecord = !isReferee && !!session?.match;
  const canViewFoulReview = !isReferee && !!session?.match;
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [eventLoading, setEventLoading] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);
  const [reviewIncident, setReviewIncident] = useState(null);
  const playerRef = useRef(null);

  const homeTeam = session?.home_team_detail;
  const awayTeam = session?.away_team_detail;

  const handleSelectIncident = useCallback(
    (incident) => {
      if (incident) {
        setSelectedIncidentId(incident.id);
        setReviewIncident(incident);
      } else {
        setSelectedIncidentId(null);
      }
    },
    []
  );

  const handleCloseReview = useCallback(() => {
    setReviewIncident(null);
  }, []);

  const handleReviewUpdate = useCallback(() => {
    onRefresh?.();
  }, [onRefresh]);

  const handleJumpToFullVideo = useCallback((seconds) => {
    playerRef.current?.seekTo?.(seconds);
  }, []);

  const handleDeleteIncident = useCallback(() => {
    onRefresh?.();
  }, [onRefresh]);

  const handleDeleteSession = () => {
    setShowDeleteDialog(false);
    onDeleteSession?.();
  };

  const handleEventSubmit = useCallback(async (data) => {
    setEventLoading(true);
    try {
      await liveApi.createEvent(session.id, data);
      setShowEventModal(false);
      onEventCreated?.();
    } catch {}
    setEventLoading(false);
  }, [session?.id, onEventCreated]);

  // Auto-refresh while any incident is still processing
  useEffect(() => {
    const terminal = ["ready_for_review", "reviewed", "dismissed", "failed"];
    const hasActive = incidents.some((inc) => !terminal.includes(inc.status));
    if (!hasActive) return;
    const id = setInterval(() => { onRefresh?.(); }, 1500);
    return () => clearInterval(id);
  }, [incidents, onRefresh]);

  return (
    <div className="flex flex-col gap-5">
      {/* ── 1. Header ─────────────────────────────────────────── */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/app/live-mode"
            className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition"
          >
            <ArrowLeft size={16} />
            Back to Live Mode
          </Link>
        </div>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Post-Live Review</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Review the full session recording and flagged incidents
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canViewMatchRecord && (
            <button
              onClick={() => navigate(`/app/matches/${session.match}`)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition shadow-sm"
            >
              <Eye size={13} />
              View Match Record
            </button>
          )}
          {canViewFoulReview && (
            <button
              onClick={() => navigate(`/app/matches/${session.match}?tab=fouls`)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              <Flag size={13} />
              Match Foul Review
            </button>
          )}
          {canDelete && (
            <button
              onClick={() => setShowDeleteDialog(true)}
              className="flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/50 px-4 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
            >
              <Trash2 size={13} />
              Delete Session
            </button>
          )}
        </div>
      </div>

      {/* ── 2. Match Record + Session Info ─────────────────────── */}
      <div className="flex flex-col lg:flex-row gap-4">
        <MatchRecordCard session={session} events={events} />
        <SessionInfoCard session={session} incidentCount={incidents.length} />
      </div>

      {/* ── 3. Video + Foul Incidents ─────────────────────────── */}
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex-1 min-w-0 space-y-2">
          <FullSessionPlayer ref={playerRef} src={session?.full_recording_url} />
          {/* Event timeline bar */}
          {session?.full_recording_duration_seconds > 0 && events?.length > 0 && (
            <EventTimelineBar events={events} duration={session.full_recording_duration_seconds} />
          )}
        </div>

        {/* Foul Incidents Sidebar */}
        <div className="lg:w-72 shrink-0 flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 overflow-hidden max-h-[520px]">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Foul Incidents
            </span>
            <span className="text-xs text-slate-400 dark:text-slate-500 font-mono">({incidents.length})</span>
          </div>
          <div className="flex-1 overflow-y-auto px-1 py-1">
            {incidents.length > 0 ? (
              <IncidentList
                incidents={incidents}
                selectedId={selectedIncidentId}
                onSelect={handleSelectIncident}
                onDelete={handleDeleteIncident}
                mode="post-live"
              />
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <p className="text-sm text-slate-400 dark:text-slate-500">No incidents yet</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Flag a moment to start tracking</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 4. Match Events (bottom) ──────────────────────────── */}
      <MatchEventsList events={events} incidents={incidents} homeTeam={homeTeam} awayTeam={awayTeam} />

      {/* ── Dialogs & Modals ──────────────────────────────────── */}
      <DeleteSessionDialog
        open={showDeleteDialog}
        onConfirm={handleDeleteSession}
        onCancel={() => setShowDeleteDialog(false)}
      />
      <EventActionModal
        open={showEventModal}
        onClose={() => setShowEventModal(false)}
        onSubmit={handleEventSubmit}
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        loading={eventLoading}
        existingEvents={events}
      />
      <IncidentReviewModal
        open={!!reviewIncident}
        incident={reviewIncident}
        sessionId={session?.id}
        onClose={handleCloseReview}
        onUpdate={handleReviewUpdate}
        onJumpToFullVideo={handleJumpToFullVideo}
      />
    </div>
  );
}
