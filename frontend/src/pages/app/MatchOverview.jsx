// src/pages/app/MatchOverview.jsx
import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../components/AuthProvider";
import useTeamsMap from "../../hooks/useTeamsMap";
import useMatch from "../../hooks/useMatch";
import { getMatchMedia, getProcessingStatus } from "../../api/matches";
import { listMatchIncidents } from "../../api/incidents";
import { getResults } from "../../api/results";
import {
  Play,
  Upload,
  Radio,
  AlertTriangle,
  FileVideo,
  BarChart3,
  CheckCircle,
  Clock,
  Calendar,
} from "lucide-react";

/** Role-based access helper */
const can = (role, allowedRoles) => allowedRoles.includes(role);

export default function MatchOverview() {
  const { id } = useParams();
  const matchId = Number(id);
  const navigate = useNavigate();

  const { user } = useAuth();
  const role = user?.role;
  const isPremium = user?.organisation?.subscription_plan === "PREMIUM";

  const { teamsMap } = useTeamsMap();
  const { match, loading: matchLoading } = useMatch(matchId);

  // Summary data
  const [mediaCount, setMediaCount] = useState(0);
  const [incidents, setIncidents] = useState({ total: 0, open: 0 });
  const [resultStatus, setResultStatus] = useState("NONE");
  const [procStatus, setProcStatus] = useState(null);

  const homeName =
    teamsMap[match?.home_team] ||
    (match?.home_team ? `Team #${match.home_team}` : "—");
  const awayName =
    teamsMap[match?.away_team] ||
    (match?.away_team ? `Team #${match.away_team}` : "—");

  useEffect(() => {
    if (!matchId) return;

    // Load summary data
    getMatchMedia(matchId)
      .then((data) => setMediaCount(data.length))
      .catch(() => setMediaCount(0));

    listMatchIncidents(matchId)
      .then((data) => {
        const open = data.filter((i) => i.status === "OPEN").length;
        setIncidents({ total: data.length, open });
      })
      .catch(() => setIncidents({ total: 0, open: 0 }));

    getResults(matchId)
      .then((data) => setResultStatus(data.result_status || "NONE"))
      .catch(() => setResultStatus("NONE"));

    getProcessingStatus(matchId)
      .then((data) => setProcStatus(data.job?.status || null))
      .catch(() => setProcStatus(null));
  }, [matchId]);

  // Role-based access - tiles only render if user has access
  const canUploadMode = can(role, ["ORG_ADMIN", "MANAGER", "ANALYST"]);
  const canLiveMode = can(role, ["ORG_ADMIN", "REFEREE"]) && isPremium;
  const canViewIncidents = can(role, ["ORG_ADMIN", "REFEREE", "ANALYST"]);
  const canViewAnalytics = can(role, ["ORG_ADMIN", "ANALYST"]);

  function getStatusTag() {
    const status = match?.status || "SCHEDULED";
    const colors = {
      SCHEDULED: "bg-gray-100 text-gray-700",
      UPLOADED: "bg-blue-100 text-blue-700",
      PROCESSING: "bg-yellow-100 text-yellow-700",
      COMPLETED: "bg-green-100 text-green-700",
    };
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${colors[status] || colors.SCHEDULED}`}>
        {status === "COMPLETED" && <CheckCircle size={12} />}
        {status === "PROCESSING" && <Clock size={12} />}
        {status}
      </span>
    );
  }

  if (matchLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Loading match...</div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Match not found</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Match Header Card */}
      <section className="rounded-xl border bg-white p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-2xl font-semibold">
              {homeName} <span className="text-gray-400 mx-2">vs</span> {awayName}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-gray-600">
              <div>
                <span className="font-medium">Venue:</span> {match.venue || "—"}
              </div>
              <div className="text-gray-300">|</div>
              <div>
                <span className="font-medium">Date:</span>{" "}
                {match.match_date
                  ? new Date(match.match_date).toLocaleString()
                  : "—"}
              </div>
              <div className="text-gray-300">|</div>
              <div>
                <span className="font-medium">Mode:</span>{" "}
                {match.analysis_mode || "UPLOAD"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {getStatusTag()}
          </div>
        </div>
      </section>

      {/* Mode Navigation Buttons - Only visible tiles render */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Upload Mode Button - only if allowed */}
        {canUploadMode && (
          <button
            onClick={() => navigate(`/app/upload?match=${matchId}`)}
            className="rounded-xl border p-6 text-left transition-all bg-white hover:border-[#0A4C8A] hover:shadow-md cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-lg bg-blue-100 flex items-center justify-center">
                <Upload className="text-[#0A4C8A]" size={24} />
              </div>
              <div>
                <div className="text-lg font-medium">Upload Mode</div>
                <div className="text-sm text-gray-500">Post-match video workflow</div>
              </div>
            </div>
            <div className="mt-4 text-xs text-gray-500">
              Upload/import video, visual clip selection, incident creation, processing
            </div>
          </button>
        )}

        {/* Live Mode Button - only if allowed AND premium */}
        {canLiveMode && (
          <button
            onClick={() => navigate(`/app/live?match=${matchId}`)}
            className="rounded-xl border p-6 text-left transition-all bg-white hover:border-[#FF6A2B] hover:shadow-md cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-lg bg-orange-100 flex items-center justify-center">
                <Radio className="text-[#FF6A2B]" size={24} />
              </div>
              <div>
                <div className="text-lg font-medium">Live Mode</div>
                <div className="text-sm text-gray-500">Live referee workflow</div>
              </div>
            </div>
            <div className="mt-4 text-xs text-gray-500">
              Stream connect, live events, auto/manual triggers, replay review
            </div>
          </button>
        )}

        {/* Incidents Button - only if allowed */}
        {canViewIncidents && (
          <button
            onClick={() => navigate(`/app/incidents?match=${matchId}`)}
            className="rounded-xl border p-6 text-left transition-all bg-white hover:border-gray-400 hover:shadow-md cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-lg bg-red-100 flex items-center justify-center">
                <AlertTriangle className="text-red-600" size={24} />
              </div>
              <div>
                <div className="text-lg font-medium">Incidents</div>
                <div className="text-sm text-gray-500">Review inbox for this match</div>
              </div>
            </div>
            <div className="mt-4 text-xs text-gray-500">
              Review all incidents from Upload & Live modes
            </div>
          </button>
        )}
      </section>

      {/* Summary Tiles */}
      <section className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <SummaryTile
          icon={<FileVideo size={20} />}
          label="Media Files"
          value={mediaCount}
          color="blue"
        />
        <SummaryTile
          icon={<AlertTriangle size={20} />}
          label="Incidents"
          value={`${incidents.open} open / ${incidents.total} total`}
          color="red"
        />
        <SummaryTile
          icon={<BarChart3 size={20} />}
          label="Result Status"
          value={resultStatus}
          color={resultStatus === "READY" ? "green" : "gray"}
        />
        <SummaryTile
          icon={<Play size={20} />}
          label="Processing"
          value={procStatus || "No jobs"}
          color={procStatus === "SUCCESS" ? "green" : procStatus === "RUNNING" ? "yellow" : "gray"}
        />
      </section>

      {/* Quick Links */}
      <section className="rounded-xl border bg-white p-6">
        <div className="text-base font-medium mb-4">Quick Navigation</div>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/app/matches"
            className="h-10 inline-flex items-center rounded-md border bg-white px-4 text-sm hover:bg-gray-50"
          >
            <Calendar size={16} className="mr-2" />
            Back to Matches
          </Link>
          {canViewAnalytics && (
            <Link
              to="/app/analytics"
              className="h-10 inline-flex items-center rounded-md border bg-white px-4 text-sm hover:bg-gray-50"
            >
              <BarChart3 size={16} className="mr-2" />
              Analytics Dashboard
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

function SummaryTile({ icon, label, value, color }) {
  const colors = {
    blue: "bg-blue-50 text-blue-700",
    red: "bg-red-50 text-red-700",
    green: "bg-green-50 text-green-700",
    yellow: "bg-yellow-50 text-yellow-700",
    gray: "bg-gray-50 text-gray-700",
  };

  return (
    <div className="rounded-xl border bg-white p-5">
      <div className={`h-10 w-10 rounded-lg ${colors[color]} flex items-center justify-center mb-3`}>
        {icon}
      </div>
      <div className="text-sm text-gray-500">{label}</div>
      <div className="text-lg font-semibold mt-1">{value}</div>
    </div>
  );
}
