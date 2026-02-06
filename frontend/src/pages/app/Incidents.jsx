import { useEffect, useMemo, useState, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { listMatches } from "../../api/matches";
import useTeamsMap from "../../hooks/useTeamsMap";
import { useAuth } from "../../components/AuthProvider";

import ReviewModal from "../../components/review/ReviewModal";

import {
  listOrgIncidents,
  listMatchIncidents,
  createManualIncident,
  overrideIncident,
  updateIncidentClip,
} from "../../api/incidents";

export default function Incidents() {
  const { user } = useAuth();
  const role = user?.role;

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const canOverride = role === "ORG_ADMIN" || role === "REFEREE";
  const canCreate = role === "ORG_ADMIN" || role === "REFEREE";

  const { teamsMap } = useTeamsMap();

  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState("");
  const [loading, setLoading] = useState(false);

  const [incidents, setIncidents] = useState([]);
  const [filter, setFilter] = useState("ALL"); // ALL | OPEN | CONFIRMED | OVERTURNED | DISMISSED
  const [source, setSource] = useState("ALL"); // ALL | MANUAL | AI
  const [videoType, setVideoType] = useState("ALL"); // ALL | UPLOAD | LIVE

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // manual create form
  const [newType, setNewType] = useState("FOUL");
  const [newTime, setNewTime] = useState(0);

  // review modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState(null);

  // Load matches on mount
  useEffect(() => {
    listMatches()
      .then((data) => {
        setMatches(data);
        // Check for match param in URL
        const urlMatchId = searchParams.get("match");
        if (urlMatchId && data.some((m) => m.id === Number(urlMatchId))) {
          setMatchId(urlMatchId);
        }
      })
      .catch(() => setErr("Failed to load matches"));
  }, [searchParams]);

  // Load incidents - either org-wide or for specific match
  const loadIncidents = useCallback(async (mid = null) => {
    setErr("");
    setMsg("");
    setLoading(true);
    try {
      let rows;
      if (mid) {
        // Load for specific match
        rows = await listMatchIncidents(mid);
      } else {
        // Load all incidents for the organisation
        rows = await listOrgIncidents();
      }
      setIncidents(rows);
    } catch (e) {
      setIncidents([]);
      const errorMsg = e?.response?.data?.detail || e?.message || "Failed to load incidents";
      setErr(errorMsg);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load incidents when matchId changes or on initial mount
  useEffect(() => {
    if (matchId) {
      loadIncidents(Number(matchId));
    } else {
      // Load all org incidents when no match selected
      loadIncidents();
    }
  }, [matchId, loadIncidents]);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === Number(matchId)),
    [matches, matchId]
  );

  const filtered = useMemo(() => {
    let rows = incidents;

    if (filter !== "ALL") rows = rows.filter((i) => i.status === filter);

    if (source !== "ALL") {
      rows = rows.filter((i) => String(i.source || "").toUpperCase() === source);
    }

    if (videoType !== "ALL") {
      rows = rows.filter((i) => {
        const refType = i.video_ref?.ref_type;
        if (videoType === "UPLOAD") return refType === "UPLOAD";
        if (videoType === "LIVE") return refType === "HLS_DVR";
        return true;
      });
    }

    // newest first
    rows = [...rows].sort((a, b) => (b.id || 0) - (a.id || 0));
    return rows;
  }, [incidents, filter, source, videoType]);

  async function onOverride(id, statusVal) {
    if (!canOverride) return setErr("Only ORG_ADMIN and REFEREE can override decisions");
    setErr("");
    setMsg("");
    try {
      const updated = await overrideIncident(id, {
        status: statusVal,
        override_reason: `Set to ${statusVal} from Incidents page`,
      });
      setIncidents((p) => p.map((x) => (x.id === updated.id ? updated : x)));
      if (selectedIncident?.id === updated.id) setSelectedIncident(updated);
      setMsg(`Incident #${id} ${statusVal.toLowerCase()}`);
    } catch (e) {
      // Extract the most useful error message
      const errMsg = e?.response?.data?.detail 
        || e?.response?.data?.status?.[0]
        || (e?.response?.data && JSON.stringify(e.response.data))
        || e?.message 
        || "Override failed";
      setErr(errMsg);
    }
  }

  async function onCreateManual() {
    if (!canCreate) return setErr("Permission denied");
    if (!matchId) return setErr("Select match first");

    setErr("");
    setMsg("Creating incident...");
    try {
      const created = await createManualIncident(Number(matchId), {
        incident_type: newType,
        event_time_seconds: Number(newTime || 0),
        payload: { note: "Manual incident from Incidents page" },
      });
      setIncidents((p) => [created, ...p]);
      setMsg("Manual incident created");
    } catch (e) {
      setErr(e?.response?.data?.detail || "Create failed");
      setMsg("");
    }
  }

  function openReview(inc) {
    setSelectedIncident(inc);
    setReviewOpen(true);
  }

  function incidentVideoRefData(inc) {
    const vr = inc?.video_ref;
    if (!vr) return null;

    if (vr.ref_type === "HLS_DVR") return { type: "HLS_DVR", hls_url: vr.hls_url };
    if (vr.ref_type === "UPLOAD") return { type: "UPLOAD", media_url: vr.media_url };

    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xl font-medium">Incidents (Review Inbox)</div>
          <div className="text-sm text-gray-500 mt-1">
            Unified review center for incidents from Upload &amp; Live modes
          </div>
        </div>
        {selectedMatch && (
          <button
            onClick={() => navigate(`/app/matches/${matchId}`)}
            className="h-10 rounded-md border bg-white px-4 text-sm hover:bg-gray-50"
          >
            ← Match Overview
          </button>
        )}
      </div>

      {(err || msg) && (
        <div
          className={[
            "rounded-lg border p-3 text-sm",
            err ? "border-red-300 bg-red-50" : "border-green-300 bg-green-50",
          ].join(" ")}
        >
          {err || msg}
        </div>
      )}

      {/* Controls */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="grid grid-cols-5 gap-4 items-start">
          <div className="col-span-2">
            <div className="text-sm mb-2">Match</div>
            <select
              className="h-10 w-full rounded-md border px-3 bg-white text-sm"
              value={matchId}
              onChange={(e) => setMatchId(e.target.value)}
            >
              <option value="">Select match</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.id} — {teamsMap[m.home_team] || m.home_team} vs{" "}
                  {teamsMap[m.away_team] || m.away_team}
                </option>
              ))}
            </select>

            <div className="mt-2 text-xs text-gray-600 min-h-[32px]">
              {selectedMatch ? (
                <>
                  Venue: <span className="font-medium">{selectedMatch.venue}</span> • Date:{" "}
                  <span className="font-medium">
                    {new Date(selectedMatch.match_date).toLocaleString()}
                  </span>
                </>
              ) : (
                <span className="text-transparent">placeholder</span>
              )}
            </div>
          </div>

          <div>
            <div className="text-sm mb-2">Status</div>
            <select
              className="h-10 w-full rounded-md border px-3 bg-white text-sm"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="ALL">ALL</option>
              <option value="OPEN">OPEN</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="OVERTURNED">OVERTURNED</option>
              <option value="DISMISSED">DISMISSED</option>
            </select>
          </div>

          <div>
            <div className="text-sm mb-2">Source</div>
            <select
              className="h-10 w-full rounded-md border px-3 bg-white text-sm"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="ALL">ALL</option>
              <option value="MANUAL">MANUAL</option>
              <option value="AUTO">AUTO</option>
              <option value="AI">AI</option>
            </select>
          </div>

          <div>
            <div className="text-sm mb-2">Video Type</div>
            <select
              className="h-10 w-full rounded-md border px-3 bg-white text-sm"
              value={videoType}
              onChange={(e) => setVideoType(e.target.value)}
            >
              <option value="ALL">ALL</option>
              <option value="UPLOAD">UPLOAD</option>
              <option value="LIVE">LIVE (HLS DVR)</option>
            </select>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => matchId && loadIncidents(Number(matchId))}
            className="h-10 rounded-md border bg-white px-4 text-sm"
            disabled={!matchId}
          >
            Refresh
          </button>
        </div>
      </section>

      {/* Manual Create */}
      <section className="rounded-lg border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-base font-medium">Manual Incident</div>
          <div className="text-xs text-gray-500">(ORG_ADMIN / REFEREE)</div>
        </div>

        <div className="grid grid-cols-3 gap-4 items-end">
          <div>
            <div className="text-sm mb-2">Type</div>
            <select
              className="h-10 w-full rounded-md border px-3 bg-white text-sm"
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              disabled={!canCreate}
            >
              <option value="FOUL">FOUL</option>
              <option value="GOAL">GOAL</option>
              <option value="CARD">CARD</option>
              <option value="NOTE">NOTE</option>
              <option value="MANUAL_REVIEW">MANUAL_REVIEW</option>
            </select>
          </div>

          <div>
            <div className="text-sm mb-2">Time (seconds)</div>
            <input
              type="number"
              className="h-10 w-full rounded-md border px-3 text-sm"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              disabled={!canCreate}
            />
          </div>

          <button
            onClick={onCreateManual}
            className="h-10 rounded-md bg-[#FF6A2B] px-4 text-sm text-white disabled:opacity-50"
            disabled={!canCreate || !matchId}
          >
            Add Incident
          </button>
        </div>
      </section>

      {/* Incidents list */}
      <section className="rounded-lg border bg-white overflow-hidden">
        <div className="grid grid-cols-8 bg-gray-50 px-4 py-2 text-xs font-medium">
          <div>ID</div>
          <div>Type</div>
          <div>Source</div>
          <div>Status</div>
          <div>Video</div>
          <div>Clip</div>
          <div>Time</div>
          <div>Actions</div>
        </div>

        {filtered.map((i) => {
          const hasVideo = !!i.video_ref;
          const videoTypeBadge = i.video_ref?.ref_type === "HLS_DVR" ? "LIVE" : i.video_ref?.ref_type === "UPLOAD" ? "UPLOAD" : "—";
          const clip =
            i.clip_start_ms != null && i.clip_end_ms != null
              ? `${Math.floor(i.clip_start_ms / 1000)}–${Math.floor(i.clip_end_ms / 1000)}s`
              : "—";
          const clipDur =
            i.clip_start_ms != null && i.clip_end_ms != null
              ? `(${((i.clip_end_ms - i.clip_start_ms) / 1000).toFixed(1)}s)`
              : "";

          return (
            <div
              key={i.id}
              className="grid grid-cols-8 px-4 py-3 text-sm border-t items-center"
            >
              <div>{i.id}</div>
              <div className="font-medium">{i.incident_type}</div>
              <div>
                <span className={`text-xs rounded px-2 py-0.5 ${
                  i.source === "AI" ? "bg-purple-100 text-purple-700" :
                  i.source === "MANUAL" ? "bg-blue-100 text-blue-700" :
                  "bg-gray-100 text-gray-700"
                }`}>
                  {String(i.source || "").toUpperCase()}
                </span>
              </div>
              <div>
                <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
                  i.status === "OPEN" ? "bg-yellow-100 text-yellow-700" :
                  i.status === "CONFIRMED" ? "bg-green-100 text-green-700" :
                  i.status === "OVERTURNED" ? "bg-red-100 text-red-700" :
                  "bg-gray-100 text-gray-700"
                }`}>
                  {i.status}
                </span>
              </div>
              <div>
                <span className={`text-xs rounded px-2 py-0.5 ${
                  videoTypeBadge === "LIVE" ? "bg-orange-100 text-orange-700" :
                  videoTypeBadge === "UPLOAD" ? "bg-blue-100 text-blue-700" :
                  "bg-gray-100 text-gray-500"
                }`}>
                  {videoTypeBadge}
                </span>
              </div>
              <div className="text-gray-600 text-xs">
                {clip} <span className="text-gray-400">{clipDur}</span>
              </div>
              <div className="text-gray-600">{i.event_time_seconds}s</div>

              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => openReview(i)}
                  className="h-8 rounded-md bg-[#0A4C8A] text-white px-3 text-xs disabled:opacity-50"
                  disabled={!hasVideo}
                  title={!hasVideo ? "No video reference" : ""}
                >
                  Review
                </button>

                <button
                  onClick={() => onOverride(i.id, "CONFIRMED")}
                  className="h-8 rounded-md bg-green-600 px-2 text-xs text-white disabled:opacity-50"
                  disabled={!canOverride || i.status === "CONFIRMED"}
                  title="Confirm"
                >
                  ✓
                </button>

                <button
                  onClick={() => onOverride(i.id, "OVERTURNED")}
                  className="h-8 rounded-md bg-red-600 px-2 text-xs text-white disabled:opacity-50"
                  disabled={!canOverride || i.status === "OVERTURNED"}
                  title="Overturn"
                >
                  ✗
                </button>

                <button
                  onClick={() => onOverride(i.id, "DISMISSED")}
                  className="h-8 rounded-md border bg-white px-2 text-xs disabled:opacity-50"
                  disabled={!canOverride || i.status === "DISMISSED"}
                  title="Dismiss"
                >
                  —
                </button>
              </div>
            </div>
          );
        })}

        {matchId && filtered.length === 0 && (
          <div className="px-4 py-6 text-sm text-gray-600">
            No incidents found for this match.
          </div>
        )}

        {!matchId && (
          <div className="px-4 py-6 text-sm text-gray-600">
            Select a match to view incidents.
          </div>
        )}
      </section>

      {/* Review modal */}
      <ReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={selectedIncident ? `Review Incident #${selectedIncident.id}` : "Review Incident"}
        videoRefData={incidentVideoRefData(selectedIncident)}
        initialClip={{
          startMs: selectedIncident?.clip_start_ms,
          endMs: selectedIncident?.clip_end_ms,
          baseMs: selectedIncident?.event_time_ms,
        }}
        onSaveClip={async ({ clip_start_ms, clip_end_ms, event_time_ms }) => {
          const updated = await updateIncidentClip(selectedIncident.id, {
            clip_start_ms,
            clip_end_ms,
            event_time_ms,
          });

          setSelectedIncident(updated);
          // Refresh the list
          loadIncidents(matchId ? Number(matchId) : null);
        }}
        onDecision={async (status) => {
          try {
            const updated = await overrideIncident(selectedIncident.id, {
              status,
              override_reason: "Decision from Review Modal",
            });
            // Update local state immediately
            setIncidents((p) => p.map((x) => (x.id === updated.id ? updated : x)));
            setSelectedIncident(updated);
            setMsg(`Incident #${selectedIncident.id} ${status.toLowerCase()}`);
            setReviewOpen(false);
          } catch (e) {
            const errMsg = e?.response?.data?.detail 
              || e?.response?.data?.status?.[0]
              || e?.message 
              || "Override failed";
            setErr(errMsg);
          }
        }}
        decisionDisabled={!canOverride}
        runDetectorDisabled={true}
      />
    </div>
  );
}
