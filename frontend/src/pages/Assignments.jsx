/**
 * Assignments — match-centric assignment management for Competition Managers.
 * Shows fixtures organized by assignment completeness.
 * CM can assign analysts and referees to specific matches.
 *
 * Separated from Members (governance) — this is operations.
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  UserCheck, UserPlus, Search, AlertTriangle, CheckCircle2,
  Calendar, X, Loader2, ChevronDown,
} from "lucide-react";
import {
  listMembers,
  listAnalystAssignments, createAnalystAssignment, deleteAnalystAssignment,
  listOfficialAssignments, createOfficialAssignment, deleteOfficialAssignment,
} from "../api/organization";
import { listMatches } from "../api/matches";
import Header from "../components/layout/Header";
import { PageContainer, Pagination, SubscriptionGateModal } from "../components/ui";
import useSubscriptionGate from "../hooks/useSubscriptionGate";

export default function Assignments() {
  const [matches, setMatches] = useState([]);
  const [members, setMembers] = useState([]);
  const [analystAssignments, setAnalystAssignments] = useState([]);
  const [officialAssignments, setOfficialAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // all | unassigned | assigned
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Active fixture for assignment editing
  const [activeMatch, setActiveMatch] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const { isPremium, gate, gateModal } = useSubscriptionGate();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, memRes, aRes, oRes] = await Promise.all([
        listMatches("all").catch(() => ({ data: [] })),
        listMembers().catch(() => ({ data: [] })),
        listAnalystAssignments().catch(() => ({ data: [] })),
        listOfficialAssignments().catch(() => ({ data: [] })),
      ]);
      setMatches(Array.isArray(mRes.data) ? mRes.data : mRes.data?.results || []);
      setMembers(Array.isArray(memRes.data) ? memRes.data : []);
      setAnalystAssignments(Array.isArray(aRes.data) ? aRes.data : []);
      setOfficialAssignments(Array.isArray(oRes.data) ? oRes.data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const analysts = useMemo(() => members.filter((m) => m.role_name === "analyst"), [members]);
  const officials = useMemo(() => members.filter((m) => m.role_name === "referee"), [members]);

  // Build enriched fixture list with assignment counts
  const enrichedMatches = useMemo(() => {
    return matches
      .filter((m) => !["finalized", "published"].includes(m.status))
      .map((m) => {
        const matchAnalysts = analystAssignments.filter((a) => a.match === m.id || a.match_id === m.id);
        const matchOfficials = officialAssignments.filter((a) => a.match === m.id || a.match_id === m.id);
        const hasAssignments = matchAnalysts.length > 0 || matchOfficials.length > 0;
        return { ...m, _analysts: matchAnalysts, _officials: matchOfficials, _hasAssignments: hasAssignments };
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [matches, analystAssignments, officialAssignments]);

  const filteredMatches = useMemo(() => {
    let list = enrichedMatches;
    if (filterMode === "unassigned") list = list.filter((m) => !m._hasAssignments);
    if (filterMode === "assigned") list = list.filter((m) => m._hasAssignments);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((m) =>
        [m.title, m.competition, m.home_team_name, m.away_team_name]
          .some((f) => (f || "").toLowerCase().includes(q))
      );
    }
    return list;
  }, [enrichedMatches, filterMode, search]);

  const unassignedCount = enrichedMatches.filter((m) => !m._hasAssignments).length;

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [filterMode, search]);

  const totalPages = Math.max(1, Math.ceil(filteredMatches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedMatches = filteredMatches.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // Assignment actions
  const handleAssignAnalyst = async (matchId, userId) => {
    if (!isPremium) { gate("Assignments"); return; }
    setAssigning(true);
    try {
      await createAnalystAssignment({ user: userId, match: matchId });
      await fetchData();
    } catch {} finally { setAssigning(false); }
  };

  const handleUnassignAnalyst = async (assignmentId) => {
    if (!isPremium) { gate("Assignments"); return; }
    setAssigning(true);
    try {
      await deleteAnalystAssignment(assignmentId);
      await fetchData();
    } catch {} finally { setAssigning(false); }
  };

  const handleAssignOfficial = async (matchId, userId) => {
    if (!isPremium) { gate("Assignments"); return; }
    setAssigning(true);
    try {
      await createOfficialAssignment({ user: userId, match: matchId });
      await fetchData();
    } catch {} finally { setAssigning(false); }
  };

  const handleUnassignOfficial = async (assignmentId) => {
    if (!isPremium) { gate("Assignments"); return; }
    setAssigning(true);
    try {
      await deleteOfficialAssignment(assignmentId);
      await fetchData();
    } catch {} finally { setAssigning(false); }
  };

  const activeMatchData = activeMatch ? enrichedMatches.find((m) => m.id === activeMatch) : null;

  // Members not yet assigned to the active match
  const availableAnalysts = useMemo(() => {
    if (!activeMatchData) return [];
    const assignedIds = activeMatchData._analysts.map((a) => a.user || a.user_id);
    return analysts.filter((m) => !assignedIds.includes(m.user_id || m.id));
  }, [activeMatchData, analysts]);

  const availableOfficials = useMemo(() => {
    if (!activeMatchData) return [];
    const assignedIds = activeMatchData._officials.map((a) => a.user || a.user_id);
    return officials.filter((m) => !assignedIds.includes(m.user_id || m.id));
  }, [activeMatchData, officials]);

  return (
    <>
      <Header title="Assignments" />
      <PageContainer className="space-y-5">

        {/* Stats bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {enrichedMatches.length} active fixture{enrichedMatches.length !== 1 ? "s" : ""}
            </p>
            {unassignedCount > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                <AlertTriangle size={12} />
                {unassignedCount} need{unassignedCount !== 1 ? "" : "s"} assignments
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{analysts.length} analyst{analysts.length !== 1 ? "s" : ""}</span>
            <span>&middot;</span>
            <span>{officials.length} official{officials.length !== 1 ? "s" : ""}</span>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fixtures…"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
            />
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
            {[
              { key: "all", label: "All", count: enrichedMatches.length },
              { key: "unassigned", label: "Unassigned", count: unassignedCount },
              { key: "assigned", label: "Assigned", count: enrichedMatches.length - unassignedCount },
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setFilterMode(f.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  filterMode === f.key
                    ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {f.label}
                <span className="ml-1 text-[10px] opacity-60">{f.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Fixture list */}
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <CheckCircle2 size={32} className="text-emerald-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {filterMode === "unassigned" ? "All fixtures have assignments." : "No fixtures found."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pagedMatches.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border bg-white p-4 shadow-sm transition dark:bg-slate-800 ${
                  activeMatch === m.id
                    ? "border-blue-400 ring-1 ring-blue-400/30 dark:border-blue-500"
                    : m._hasAssignments
                      ? "border-slate-200 dark:border-slate-700"
                      : "border-amber-200 dark:border-amber-700/50"
                }`}
              >
                {/* Fixture header */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/app/matches/${m.id}`}
                      className="text-sm font-semibold text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                    >
                      {m.title || "Untitled"}
                    </Link>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Calendar size={11} />
                      <span>{m.scheduled_kickoff ? new Date(m.scheduled_kickoff).toLocaleDateString() : "No date"}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        m.status === "draft" ? "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                        : m.status === "scheduled" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                        : m.status === "live" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                      }`}>
                        {m.status}
                      </span>
                    </div>
                  </div>

                  {/* Assignment badges */}
                  <div className="flex items-center gap-2">
                    <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      m._analysts.length > 0
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                        : "bg-slate-100 text-slate-400 dark:bg-slate-700 dark:text-slate-500"
                    }`}>
                      <UserCheck size={11} /> {m._analysts.length} analyst{m._analysts.length !== 1 ? "s" : ""}
                    </span>
                    <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      m._officials.length > 0
                        ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                        : "bg-slate-100 text-slate-400 dark:bg-slate-700 dark:text-slate-500"
                    }`}>
                      <UserCheck size={11} /> {m._officials.length} official{m._officials.length !== 1 ? "s" : ""}
                    </span>
                    <button
                      onClick={() => setActiveMatch(activeMatch === m.id ? null : m.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300 transition"
                    >
                      <ChevronDown size={16} className={`transition ${activeMatch === m.id ? "rotate-180" : ""}`} />
                    </button>
                  </div>
                </div>

                {/* Expanded assignment panel */}
                {activeMatch === m.id && activeMatchData && (
                  <div className="mt-4 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-700">
                    {/* Analysts */}
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Analysts
                      </p>
                      <div className="space-y-1.5">
                        {activeMatchData._analysts.map((a) => {
                          const member = members.find((mb) => (mb.user_id || mb.id) === (a.user || a.user_id));
                          return (
                            <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-700/50">
                              <span className="text-sm text-slate-700 dark:text-slate-200">
                                {member?.first_name || member?.username || `User ${a.user || a.user_id}`}
                              </span>
                              <button
                                onClick={() => handleUnassignAnalyst(a.id)}
                                disabled={assigning}
                                className="rounded p-1 text-red-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 transition"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          );
                        })}
                        {availableAnalysts.length > 0 && (
                          <AssignDropdown
                            label="Add analyst"
                            options={availableAnalysts.map((a) => ({
                              id: a.user_id || a.id,
                              label: a.first_name || a.username || `User ${a.user_id || a.id}`,
                            }))}
                            onSelect={(userId) => handleAssignAnalyst(m.id, userId)}
                            disabled={assigning}
                          />
                        )}
                        {availableAnalysts.length === 0 && activeMatchData._analysts.length === 0 && (
                          <p className="text-xs text-slate-400 dark:text-slate-500 italic">No analysts in organization.</p>
                        )}
                      </div>
                    </div>

                    {/* Officials */}
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Referees
                      </p>
                      <div className="space-y-1.5">
                        {activeMatchData._officials.map((a) => {
                          const member = members.find((mb) => (mb.user_id || mb.id) === (a.user || a.user_id));
                          return (
                            <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-700/50">
                              <span className="text-sm text-slate-700 dark:text-slate-200">
                                {member?.first_name || member?.username || `User ${a.user || a.user_id}`}
                              </span>
                              <button
                                onClick={() => handleUnassignOfficial(a.id)}
                                disabled={assigning}
                                className="rounded p-1 text-red-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 transition"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          );
                        })}
                        {availableOfficials.length > 0 && (
                          <AssignDropdown
                            label="Add official"
                            options={availableOfficials.map((a) => ({
                              id: a.user_id || a.id,
                              label: a.first_name || a.username || `User ${a.user_id || a.id}`,
                            }))}
                            onSelect={(userId) => handleAssignOfficial(m.id, userId)}
                            disabled={assigning}
                          />
                        )}
                        {availableOfficials.length === 0 && activeMatchData._officials.length === 0 && (
                          <p className="text-xs text-slate-400 dark:text-slate-500 italic">No referees in organization.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {/* Pagination */}
        {filteredMatches.length > PAGE_SIZE && (
          <Pagination
            page={safePage}
            totalPages={totalPages}
            count={filteredMatches.length}
            onPageChange={setPage}
          />
        )}      </PageContainer>
      <SubscriptionGateModal {...gateModal} />
    </>
  );
}

/** Dropdown to add an assignment */
function AssignDropdown({ label, options, onSelect, disabled }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        disabled={disabled}
        className="flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-500 hover:border-blue-400 hover:text-blue-600 dark:border-slate-600 dark:text-slate-400 dark:hover:border-blue-500 dark:hover:text-blue-400 transition disabled:opacity-50"
      >
        {disabled ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
        {label}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-10 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-600 dark:bg-slate-800">
          {options.map((opt) => (
            <button
              key={opt.id}
              onClick={() => { onSelect(opt.id); setOpen(false); }}
              className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
