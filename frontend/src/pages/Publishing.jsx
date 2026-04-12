/**
 * Publishing — org_admin manages match visibility.
 * Publication requests live on a separate page (/app/publish/requests).
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Globe, Lock, Eye, Search, Loader2, ChevronDown, ChevronLeft, ChevronRight,
  CheckCircle2, Calendar, Video, ExternalLink, Bell,
  MapPin, Trophy, ArrowRight,
} from "lucide-react";
import { listMatches, publishMatch, getPublicationRequestCount } from "../api/matches";
import Header from "../components/layout/Header";
import { PageContainer, SubscriptionGateModal } from "../components/ui";
import useSubscriptionGate from "../hooks/useSubscriptionGate";
import { VisBadge, WorkflowStatusBadge as StatusBadge } from "../components/shared/WorkflowBadges";
import { formatDateTime, fromDateTimeLocalValue, toDateTimeLocalValue } from "../utils/format";

/* ── constants ── */
const PAGE_SIZE = 20;

/* Visibility config with toggle-button styles */
const VIS = {
  private:  { label: "Private",  icon: Lock,  border: "border-slate-300 dark:border-slate-500", activeBg: "bg-slate-200 dark:bg-slate-600", text: "text-slate-600 dark:text-slate-300", bg: "bg-slate-100 dark:bg-slate-700" },
  org_only: { label: "Org Only", icon: Eye,   border: "border-blue-400 dark:border-blue-500",  activeBg: "bg-blue-100 dark:bg-blue-900/50", text: "text-blue-700 dark:text-blue-300",   bg: "bg-blue-50 dark:bg-blue-900/30" },
  public:   { label: "Public",   icon: Globe, border: "border-emerald-400 dark:border-emerald-500", activeBg: "bg-emerald-100 dark:bg-emerald-900/50", text: "text-emerald-700 dark:text-emerald-300", bg: "bg-emerald-50 dark:bg-emerald-900/30" },
};

/* ── helpers ── */
function getTeams(m) {
  if (m.team_assignments?.length) {
    const sorted = [...m.team_assignments].sort((a, b) => a.slot - b.slot);
    return { home: sorted[0]?.team_name || sorted[0]?.team?.name || "Team 1", away: sorted[1]?.team_name || sorted[1]?.team?.name || "Team 2" };
  }
  return { home: m.home_team_name || m.team_1_name || "Team 1", away: m.away_team_name || m.team_2_name || "Team 2" };
}

const fmtDateTime = formatDateTime;

/* ================================================================== */
export default function Publishing() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [publishing, setPublishing] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState(null);
  const { isPremium, gate, gateModal } = useSubscriptionGate();

  /* ── fetch ── */
  const fetchData = useCallback(async () => {
    setError(null);
    try {
      const [mRes, cRes] = await Promise.all([listMatches("all"), getPublicationRequestCount().catch(() => ({ data: { count: 0 } }))]);
      const mData = mRes.data.results || mRes.data;
      setMatches(Array.isArray(mData) ? mData : []);
      setPendingCount(cRes.data?.count || 0);
    } catch (err) {
      console.error("Publishing fetch error:", err);
      setError(err?.response?.data?.detail || err.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setLoading(true); fetchData(); }, [fetchData]);

  // Reset page when filter/search changes
  useEffect(() => { setPage(1); }, [filter, statusFilter, search]);

  /* ── derived ── */
  const counts = useMemo(() => ({
    total: matches.length,
    private: matches.filter((m) => (m.visibility || "private") === "private").length,
    org_only: matches.filter((m) => m.visibility === "org_only").length,
    public: matches.filter((m) => m.visibility === "public").length,
  }), [matches]);

  const statusCounts = useMemo(() => ({
    total: matches.length,
    completed: matches.filter((m) => m.status === "completed").length,
    scheduled: matches.filter((m) => m.status === "scheduled").length,
    live: matches.filter((m) => m.status === "live").length,
    draft: matches.filter((m) => m.status === "draft").length,
    uploaded: matches.filter((m) => m.status === "uploaded").length,
    processing: matches.filter((m) => m.status === "processing").length,
  }), [matches]);

  const filtered = useMemo(() => {
    let list = [...matches];
    if (filter !== "all") list = list.filter((m) => (m.visibility || "private") === filter);
    if (statusFilter !== "all") list = list.filter((m) => m.status === statusFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((m) => {
        const t = getTeams(m);
        return [m.title, m.competition, t.home, t.away].some((f) => (f || "").toLowerCase().includes(q));
      });
    }
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [matches, filter, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  /* ── actions ── */
  const handlePublish = async (matchId, payload) => {
    // Gate public visibility behind premium
    if (payload?.visibility === "public" && !isPremium) {
      gate("Public Visibility");
      return;
    }
    setPublishing(matchId);
    try {
      await publishMatch(matchId, payload);
      await fetchData();
    } catch (err) {
      console.error("Publish error:", err?.response?.data || err.message);
    } finally {
      setPublishing(null);
    }
  };

  /* ── filter tabs ── */
  const tabs = [
    { key: "all",      label: "All",      count: counts.total },
    { key: "private",  label: "Private",  count: counts.private },
    { key: "org_only", label: "Org Only", count: counts.org_only },
    { key: "public",   label: "Public",   count: counts.public },
  ];

  const statusTabs = [
    { key: "all",        label: "All",        count: statusCounts.total },
    { key: "completed",  label: "Completed",  count: statusCounts.completed },
    { key: "scheduled",  label: "Scheduled",  count: statusCounts.scheduled },
    { key: "live",       label: "Live",       count: statusCounts.live },
    { key: "draft",      label: "Draft",      count: statusCounts.draft },
    { key: "uploaded",   label: "Uploaded",   count: statusCounts.uploaded },
    { key: "processing", label: "Processing", count: statusCounts.processing },
  ].filter((t) => t.key === "all" || t.count > 0);

  /* ================================================================ */
  return (
    <>
      <Header title="Publishing" />
      <PageContainer className="space-y-5">

        {/* Publication Requests — always visible */}
        <Link
          to="/app/publish/requests"
          className="group flex items-center justify-between rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:border-blue-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-600"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/30">
              <Bell size={18} className="text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Publication Requests
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {pendingCount > 0
                  ? `${pendingCount} pending request${pendingCount !== 1 ? "s" : ""} awaiting review`
                  : "No pending requests — view history"}
              </p>
            </div>
            {pendingCount > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                {pendingCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs font-medium text-slate-400 transition group-hover:text-blue-600 dark:group-hover:text-blue-400">
            View <ArrowRight size={14} />
          </div>
        </Link>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-700 dark:bg-red-900/20 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Toolbar: search + filter tabs */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, team, or competition…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
            />
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  filter === t.key
                    ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {t.label}
                <span className="ml-1 text-[10px] opacity-60">{t.count}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
            {statusTabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setStatusFilter(t.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === t.key
                    ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {t.label}
                <span className="ml-1 text-[10px] opacity-60">{t.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Results info */}
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} fixture{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Match list */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : paged.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <CheckCircle2 size={32} className="text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {filter !== "all" || search ? "No fixtures match this filter." : "No fixtures yet."}
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {paged.map((m) => (
                <MatchCard
                  key={m.id}
                  m={m}
                  expanded={expanded}
                  setExpanded={setExpanded}
                  publishing={publishing}
                  onPublish={handlePublish}
                />
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </PageContainer>
      <SubscriptionGateModal {...gateModal} />
    </>
  );
}

/* ════════════════════════════════════════════════════════════════════
   MATCH CARD
   ════════════════════════════════════════════════════════════════════ */
function MatchCard({ m, expanded, setExpanded, publishing, onPublish }) {
  const vis = m.visibility || "private";
  const isExp = expanded === m.id;
  const isUpdating = publishing === m.id;
  const teams = getTeams(m);
  const hasScore = m.goals_home != null && m.goals_away != null;

  return (
    <div className={`rounded-xl border bg-white shadow-sm transition dark:bg-slate-800 ${
      vis === "public" ? "border-emerald-200 dark:border-emerald-700/50" : "border-slate-200 dark:border-slate-700"
    }`}>
      <div className="flex items-center gap-4 p-4">
        {/* Left: teams + meta */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
              {teams.home} vs {teams.away}
            </span>
            {hasScore && (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold tabular-nums text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                {m.goals_home} – {m.goals_away}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            {m.title && <span className="font-medium">{m.title}</span>}
            {(m.uploaded_by_first_name || m.uploaded_by_username) && (
              <span className="text-slate-400 dark:text-slate-500">by {m.uploaded_by_first_name || m.uploaded_by_username}</span>
            )}
            {m.competition && <span className="flex items-center gap-1"><Trophy size={10} /> {m.competition}</span>}
            {m.venue && <span className="flex items-center gap-1"><MapPin size={10} /> {m.venue}</span>}
            {m.scheduled_kickoff && <span className="flex items-center gap-1"><Calendar size={10} /> {fmtDateTime(m.scheduled_kickoff)}</span>}
            <StatusBadge status={m.status} />
            <VisBadge vis={vis} />
          </div>
        </div>

        {/* Right: open match + visibility buttons */}
        <div className="flex items-center gap-2">
          <Link
            to={`/app/matches/${m.id}`}
            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-blue-600 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-blue-400"
          >
            <ExternalLink size={12} /> Open
          </Link>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-600" />
          {Object.entries(VIS).map(([val, cfg]) => {
            const Icon = cfg.icon;
            const active = vis === val;
            return (
              <button
                key={val}
                onClick={() => onPublish(m.id, { visibility: val })}
                disabled={isUpdating}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? `${cfg.border} ${cfg.activeBg} ${cfg.text}`
                    : "border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600 dark:border-slate-600 dark:text-slate-500 dark:hover:border-slate-500 dark:hover:text-slate-300"
                } disabled:opacity-50`}
              >
                {isUpdating && active ? <Loader2 size={12} className="animate-spin" /> : <Icon size={12} />}
                <span className="hidden sm:inline">{cfg.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => setExpanded(isExp ? null : m.id)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300 transition"
          >
            <ChevronDown size={16} className={`transition ${isExp ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {/* Expanded panel */}
      {isExp && (
        <div className="border-t border-slate-100 px-4 pb-4 pt-3 dark:border-slate-700 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
              <Calendar size={11} className="inline mr-1" />Scheduled Kickoff
            </label>
            <div className="flex items-center gap-2">
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(m.scheduled_kickoff)}
                onChange={(e) => onPublish(m.id, { scheduled_kickoff: fromDateTimeLocalValue(e.target.value) })}
                disabled={isUpdating}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 disabled:opacity-50"
              />
              {m.scheduled_kickoff && (
                <button onClick={() => onPublish(m.id, { scheduled_kickoff: null })} disabled={isUpdating} className="text-[10px] text-red-500 hover:text-red-700 disabled:opacity-50">Clear</button>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Video size={11} className="inline mr-1" />Public Video
              </label>
              <p className="text-[10px] text-slate-400">Allow video playback on the public page</p>
            </div>
            <button
              onClick={() => onPublish(m.id, { video_is_public: !m.video_is_public })}
              disabled={isUpdating}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                m.video_is_public ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
              } disabled:opacity-50`}
            >
              <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition ${m.video_is_public ? "translate-x-4" : "translate-x-0.5"}`} />
            </button>
          </div>
          {vis === "public" && (
            <Link to={`/matches/${m.id}`} className="flex items-center gap-1.5 text-xs text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300 font-medium">
              <ExternalLink size={12} /> View public page
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
