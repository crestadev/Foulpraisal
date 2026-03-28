import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Search, Filter, X, Loader2, ChevronDown, ChevronRight, Building2, User, CreditCard, MessageSquare, Shield, Activity, Clock } from "lucide-react";
import { getAuditLogs, getAuditLogFilters } from "../../api/organization";
import { PageContainer, SectionCard, Pagination } from "../../components/ui";

/* ── Category badge config ─────────────────────────────────── */
const CATEGORY_CONFIG = {
  organization: { label: "Organization", icon: Building2, cls: "bg-blue-50 text-blue-700 ring-blue-600/10 dark:bg-blue-900/30 dark:text-blue-300 dark:ring-blue-400/20" },
  user:         { label: "User",         icon: User,      cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/10 dark:bg-emerald-900/30 dark:text-emerald-300 dark:ring-emerald-400/20" },
  subscription: { label: "Subscription", icon: CreditCard, cls: "bg-purple-50 text-purple-700 ring-purple-600/10 dark:bg-purple-900/30 dark:text-purple-300 dark:ring-purple-400/20" },
  payment:      { label: "Payment",      icon: CreditCard, cls: "bg-orange-50 text-orange-700 ring-orange-600/10 dark:bg-orange-900/30 dark:text-orange-300 dark:ring-orange-400/20" },
  support:      { label: "Support",      icon: MessageSquare, cls: "bg-rose-50 text-rose-700 ring-rose-600/10 dark:bg-rose-900/30 dark:text-rose-300 dark:ring-rose-400/20" },
  system:       { label: "System",       icon: Shield,    cls: "bg-slate-50 text-slate-600 ring-slate-500/10 dark:bg-slate-700/50 dark:text-slate-300 dark:ring-slate-400/20" },
};

function CategoryBadge({ category }) {
  const cfg = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.system;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${cfg.cls}`}>
      <Icon size={10} />
      {cfg.label}
    </span>
  );
}

/* ── Expandable technical details ───────────────────────────── */
function DetailPanel({ details, techRefs }) {
  const entries = [];
  // Show tech refs first
  if (techRefs && Object.keys(techRefs).length > 0) {
    Object.entries(techRefs).forEach(([k, v]) => entries.push([k, v]));
  }
  // Then other details
  if (details && typeof details === "object") {
    Object.entries(details).forEach(([k, v]) => entries.push([k, v]));
  }
  if (entries.length === 0) {
    return <p className="py-1.5 text-[11px] text-slate-400 italic">No additional details.</p>;
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
      {entries.map(([key, val]) => (
        <div key={key} className="contents">
          <dt className="font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">{key.replace(/_/g, " ")}</dt>
          <dd className="text-slate-600 dark:text-slate-300 break-all font-mono">
            {typeof val === "object" && val !== null ? JSON.stringify(val) : String(val ?? "\u2014")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* ── Date helpers ───────────────────────────────────────────── */
function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    + ", " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/* ── Group consecutive logs that share the same group_key ──── */
function groupLogs(logs) {
  const groups = [];
  for (const log of logs) {
    const key = log.group_key || "";
    if (key && groups.length > 0 && groups[groups.length - 1].key === key) {
      groups[groups.length - 1].items.push(log);
    } else {
      groups.push({ key, primary: log, items: [log] });
    }
  }
  return groups;
}

/* ── Single audit item (used in both primary display & nested) */
function AuditItem({ log, isNested = false, isExpanded, onToggle }) {
  return (
    <div className={isNested ? "" : ""}>
      <button
        type="button"
        onClick={onToggle}
        className={`flex w-full items-start gap-2.5 text-left transition-colors rounded-lg ${
          isNested
            ? "py-1.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-700/30"
            : "py-2.5 px-2 hover:bg-slate-50/80 dark:hover:bg-slate-700/20"
        }`}
      >
        {/* Expand indicator */}
        <ChevronRight
          size={12}
          className={`mt-1 shrink-0 text-slate-300 dark:text-slate-600 transition-transform ${isExpanded ? "rotate-90" : ""}`}
        />

        <div className="min-w-0 flex-1 space-y-0.5">
          {/* Line 1: action label + badge */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`font-semibold text-slate-800 dark:text-slate-100 ${isNested ? "text-xs" : "text-[13px]"}`}>
              {log.action_label}
            </span>
            <CategoryBadge category={log.action_category} />
          </div>

          {/* Line 2: clean summary */}
          {log.summary && log.summary !== log.action_label && (
            <p className={`text-slate-500 dark:text-slate-400 leading-snug ${isNested ? "text-[11px]" : "text-xs"}`}>
              {log.summary}
            </p>
          )}

          {/* Line 3: meta — actor · org · date */}
          <div className={`flex flex-wrap items-center gap-x-2 text-slate-400 dark:text-slate-500 ${isNested ? "text-[10px]" : "text-[11px]"}`}>
            <span className="font-medium text-slate-500 dark:text-slate-400">{log.actor_username || "System"}</span>
            {log.actor_org && (
              <>
                <span className="text-slate-300 dark:text-slate-600">&middot;</span>
                <span>{log.actor_org}</span>
              </>
            )}
            <span className="text-slate-300 dark:text-slate-600">&middot;</span>
            <span>{formatDate(log.created_at)}</span>
          </div>
        </div>
      </button>

      {/* Expanded tech details */}
      {isExpanded && (
        <div className={`pb-2 ${isNested ? "pl-7 pr-2" : "pl-7 pr-2"}`}>
          <div className="rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
            <DetailPanel details={log.details} techRefs={log.tech_refs} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ── A group of related audit events ───────────────────────── */
function AuditGroup({ group, expandedId, setExpandedId }) {
  const [childrenOpen, setChildrenOpen] = useState(false);
  const hasRelated = group.items.length > 1;

  return (
    <div className="relative">
      {/* Primary event */}
      <AuditItem
        log={group.primary}
        isExpanded={expandedId === group.primary.id}
        onToggle={() => setExpandedId(expandedId === group.primary.id ? null : group.primary.id)}
      />

      {/* Related events toggle */}
      {hasRelated && (
        <div className="pl-7 pb-1">
          <button
            type="button"
            onClick={() => setChildrenOpen(!childrenOpen)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <Clock size={10} />
            {childrenOpen ? "Hide" : "Show"} {group.items.length - 1} related event{group.items.length - 1 > 1 ? "s" : ""}
            <ChevronDown size={10} className={`transition-transform ${childrenOpen ? "rotate-180" : ""}`} />
          </button>

          {childrenOpen && (
            <div className="mt-1 ml-1 space-y-0.5 border-l-2 border-slate-100 pl-2 dark:border-slate-700">
              {group.items.slice(1).map((log) => (
                <AuditItem
                  key={log.id}
                  log={log}
                  isNested
                  isExpanded={expandedId === log.id}
                  onToggle={() => setExpandedId(expandedId === log.id ? null : log.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════ */
export default function OwnerAuditLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);

  const [search, setSearch] = useState("");
  const [targetType, setTargetType] = useState("");
  const [actor, setActor] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [expandedId, setExpandedId] = useState(null);
  const [filterOpts, setFilterOpts] = useState({ target_types: [], actors: [] });

  const debounceRef = useRef(null);

  useEffect(() => {
    getAuditLogFilters().then(({ data }) => setFilterOpts(data)).catch(() => {});
  }, []);

  const fetchPage = useCallback(
    async (p, params = {}) => {
      setLoading(true);
      try {
        const query = {
          page: p,
          ...(params.search !== undefined ? { search: params.search } : search ? { search } : {}),
          ...(params.target_type !== undefined ? (params.target_type ? { target_type: params.target_type } : {}) : targetType ? { target_type: targetType } : {}),
          ...(params.actor !== undefined ? (params.actor ? { actor: params.actor } : {}) : actor ? { actor } : {}),
          ...(params.date_from !== undefined ? (params.date_from ? { date_from: params.date_from } : {}) : dateFrom ? { date_from: dateFrom } : {}),
          ...(params.date_to !== undefined ? (params.date_to ? { date_to: params.date_to } : {}) : dateTo ? { date_to: dateTo } : {}),
        };
        const { data } = await getAuditLogs(query);
        setLogs(data.results || []);
        setTotalPages(data.total_pages || 1);
        setCount(data.count || 0);
        setPage(data.page || p);
      } finally {
        setLoading(false);
      }
    },
    [search, targetType, actor, dateFrom, dateTo],
  );

  useEffect(() => { fetchPage(1); }, []);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchPage(1, { search: val }), 400);
  };

  const handleFilterChange = (setter, paramKey) => (e) => {
    const val = e.target.value;
    setter(val);
    fetchPage(1, { [paramKey]: val });
  };

  const handleDateChange = (setter, paramKey) => (e) => {
    const val = e.target.value;
    setter(val);
    fetchPage(1, { [paramKey]: val });
  };

  const clearFilters = () => {
    setSearch(""); setTargetType(""); setActor(""); setDateFrom(""); setDateTo("");
    fetchPage(1, { search: "", target_type: "", actor: "", date_from: "", date_to: "" });
  };

  const hasFilters = search || targetType || actor || dateFrom || dateTo;

  // Group consecutive logs sharing the same payment reference
  const groups = useMemo(() => groupLogs(logs), [logs]);

  const inputCls = "rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";

  return (
    <PageContainer className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Audit Logs</h1>
        {count > 0 && !loading && (
          <span className="text-xs text-slate-400 dark:text-slate-500">{count} total events</span>
        )}
      </div>

      {/* ── Search & Filter toolbar ──────────────────────────── */}
      <SectionCard className="p-5">
        {/* Row 1: Search */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-lg">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={handleSearchChange}
              placeholder="Search actions, actors, targets..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-700 placeholder-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
            />
          </div>
          {hasFilters && (
            <button onClick={clearFilters} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 transition-colors">
              <X size={13} /> Clear filters
            </button>
          )}
        </div>

        {/* Row 2: Filters */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-700/60">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Filter size={13} /> Filters:
          </div>

          <select value={targetType} onChange={handleFilterChange(setTargetType, "target_type")} className={inputCls}>
            <option value="">All types</option>
            {filterOpts.target_types.map((t) => (
              <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1).replace("_", " ")}</option>
            ))}
          </select>

          <select value={actor} onChange={handleFilterChange(setActor, "actor")} className={inputCls}>
            <option value="">All actors</option>
            {filterOpts.actors.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>

          <div className="flex items-center gap-2">
            <input type="date" value={dateFrom} onChange={handleDateChange(setDateFrom, "date_from")} className={inputCls} title="From date" />
            <span className="text-xs text-slate-400 dark:text-slate-500">to</span>
            <input type="date" value={dateTo} onChange={handleDateChange(setDateTo, "date_to")} className={inputCls} title="To date" />
          </div>
        </div>
      </SectionCard>

      {/* ── Log list ─────────────────────────────────────────── */}
      <SectionCard>
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 size={22} className="animate-spin text-blue-500" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-14 text-center">
            <Activity size={32} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-400 dark:text-slate-500">
              {hasFilters ? "No audit logs match your filters." : "No audit logs recorded yet."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {groups.map((g) => (
              <AuditGroup
                key={g.primary.id}
                group={g}
                expandedId={expandedId}
                setExpandedId={setExpandedId}
              />
            ))}
          </div>
        )}

        {/* ── Pagination footer ─────────────────────────────── */}
        {totalPages > 1 && (
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-700/60">
            <Pagination
              page={page}
              totalPages={totalPages}
              count={count}
              onPageChange={(p) => fetchPage(p)}
            />
          </div>
        )}
      </SectionCard>
    </PageContainer>
  );
}
