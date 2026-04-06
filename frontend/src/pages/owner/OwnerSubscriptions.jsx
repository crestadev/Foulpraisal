import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  CreditCard, MoreHorizontal, Check, ArrowUpDown, Shield,
  Building2, Activity, Users, Search, Filter, X, Loader2,
  Crown, RotateCcw, ArrowDownCircle,
} from "lucide-react";
import { listAllSubscriptions, manageSubscription, listPlans } from "../../api/organization";
import { PageContainer, SectionCard, ConfirmModal, Pagination } from "../../components/ui";

/* -- Helpers ------------------------------------------------ */
const STATUS_STYLES = {
  active:   "bg-green-50  text-green-700  dark:bg-green-900/30  dark:text-green-300",
  inactive: "bg-slate-100 text-slate-600  dark:bg-slate-700     dark:text-slate-400",
  expired:  "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
};

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

/* -- Portal-based row action menu --------------------------- */
function RowActionMenu({ triggerRef, open, onClose, children }) {
  const menuRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0, flipUp: false });

  useEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < 220;
    setPos({
      top: flipUp ? rect.top + window.scrollY : rect.bottom + window.scrollY + 4,
      left: rect.right + window.scrollX,
      flipUp,
    });
  }, [open, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const handle = (e) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target) &&
        !triggerRef.current?.contains(e.target)
      ) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  return createPortal(
    <div
      ref={menuRef}
      style={{
        position: "absolute",
        top: pos.flipUp ? undefined : pos.top,
        bottom: pos.flipUp
          ? `${document.documentElement.scrollHeight - pos.top + 4}px`
          : undefined,
        left: pos.left,
        transform: "translateX(-100%)",
      }}
      className="z-[9999] min-w-[190px] rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-slate-600 dark:bg-slate-800"
    >
      {children}
    </div>,
    document.body,
  );
}

function MenuItem({ icon: Icon, label, active, disabled, onClick }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] transition-colors ${
        disabled
          ? "cursor-default text-slate-300 dark:text-slate-600"
          : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700"
      } ${active ? "font-semibold" : ""}`}
    >
      {Icon && <Icon size={14} className="shrink-0 text-slate-400" />}
      <span className="flex-1">{label}</span>
      {active && <Check size={13} className="shrink-0 text-green-500" />}
    </button>
  );
}

function MenuDivider({ label }) {
  return (
    <div className="mx-3 mt-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-700">
      <span className="block px-0.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
        {label}
      </span>
    </div>
  );
}

/* -- Toast -------------------------------------------------- */
function Toast({ message, type, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [onDone]);

  const colors =
    type === "error" ? "bg-red-600 text-white" : "bg-green-600 text-white";

  return createPortal(
    <div
      className={`fixed bottom-6 right-6 z-[9999] rounded-xl px-5 py-3 text-sm font-medium shadow-lg ${colors} animate-[fadeIn_0.2s_ease-out]`}
    >
      {message}
    </div>,
    document.body,
  );
}

/* -- Stat card ---------------------------------------------- */
function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-700 dark:bg-slate-800">
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-xl ${accent}`}
      >
        <Icon size={18} />
      </div>
      <div>
        <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
          {value}
        </p>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {label}
        </p>
      </div>
    </div>
  );
}

/* -- Main component ----------------------------------------- */
export default function OwnerSubscriptions() {
  const [subs, setSubs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);

  /* toolbar filters */
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const fetchPage = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const [subsRes, plansRes] = await Promise.all([
        listAllSubscriptions({ page: p }),
        listPlans(),
      ]);
      setSubs(subsRes.data.results || []);
      setTotalPages(subsRes.data.total_pages || 1);
      setCount(subsRes.data.count || 0);
      setPage(subsRes.data.page || p);
      setPlans(plansRes.data);
    } catch {
      /* endpoints may not exist yet */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(1);
  }, [fetchPage]);

  /* filtered list */
  const filtered = useMemo(() => {
    let list = subs;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((s) =>
        (s.organization_name || "").toLowerCase().includes(q),
      );
    }
    if (planFilter !== "all") {
      list = list.filter(
        (s) => (s.plan_name || "").toLowerCase() === planFilter,
      );
    }
    if (statusFilter !== "all") {
      list = list.filter((s) => s.status === statusFilter);
    }
    return list;
  }, [subs, search, planFilter, statusFilter]);

  const closeMenu = useCallback(() => setOpenMenuId(null), []);

  /* Handle confirmed manage action */
  const handleManage = async () => {
    if (!confirm) return;
    setSaving(true);
    try {
      const { data: updated } = await manageSubscription(
        confirm.subId,
        confirm.payload,
      );
      setSubs((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s)),
      );
      setToast({
        message: "Subscription updated successfully.",
        type: "success",
      });
    } catch (err) {
      const detail =
        err?.response?.data?.detail || "Failed to update subscription.";
      setToast({ message: detail, type: "error" });
    } finally {
      setSaving(false);
      setConfirm(null);
    }
  };

  const requestPlanChange = (sub, planId) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan) return;
    closeMenu();
    setConfirm({
      subId: sub.id,
      payload: { plan_id: planId },
      title: "Change subscription plan",
      body: `Switch "${sub.organization_name}" from ${sub.plan_name} to ${plan.display_name}?`,
    });
  };

  const requestStatusChange = (sub, newStatus) => {
    closeMenu();
    setConfirm({
      subId: sub.id,
      payload: { status: newStatus },
      title: "Change subscription status",
      body: `Mark "${sub.organization_name}" as ${cap(newStatus)}?`,
    });
  };

  const requestQuickAction = (sub, action) => {
    closeMenu();
    const labels = {
      activate_premium: { title: "Activate Premium", body: `Activate Premium plan for "${sub.organization_name}" (365 days)?` },
      renew: { title: "Renew Premium", body: `Renew Premium plan for "${sub.organization_name}" for another year?` },
      downgrade: { title: "Downgrade to Free", body: `Downgrade "${sub.organization_name}" to the Free plan? They will lose premium features immediately.` },
    };
    const lbl = labels[action] || { title: cap(action), body: `Perform ${action} on "${sub.organization_name}"?` };
    const payload = { action };
    if (action === "activate_premium") payload.duration_days = 365;
    setConfirm({ subId: sub.id, payload, title: lbl.title, body: lbl.body });
  };

  /* derived stats (from current page) */
  const stats = {
    total: count,
    active: subs.filter((s) => s.status === "active").length,
    premium: subs.filter(
      (s) => (s.plan_name || "").toLowerCase() === "premium",
    ).length,
    members: subs.reduce((n, s) => n + (s.member_count || 0), 0),
  };

  const hasActiveFilters =
    search.trim() || planFilter !== "all" || statusFilter !== "all";

  const clearFilters = () => {
    setSearch("");
    setPlanFilter("all");
    setStatusFilter("all");
  };

  /* Render */
  if (loading) {
    return (
      <PageContainer>
        <div className="flex justify-center py-20">
          <Loader2 size={28} className="animate-spin text-blue-500" />
        </div>
      </PageContainer>
    );
  }

  const statusOptions = ["active", "inactive"];

  /* plan names for filter dropdown */
  const planNames = plans.map((p) => p.display_name);

  return (
    <PageContainer className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Subscriptions
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage organization plans and statuses
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={CreditCard}
          label="Total Subscriptions"
          value={stats.total}
          accent="bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
        />
        <StatCard
          icon={Activity}
          label="Active"
          value={stats.active}
          accent="bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400"
        />
        <StatCard
          icon={Shield}
          label="Premium Plans"
          value={stats.premium}
          accent="bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400"
        />
        <StatCard
          icon={Users}
          label="Total Members"
          value={stats.members}
          accent="bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400"
        />
      </div>

      {/* Toolbar: search + filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {/* search */}
        <div className="relative flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            placeholder="Search organizations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-900/40"
          />
        </div>

        {/* plan filter */}
        <div className="flex items-center gap-2">
          <Filter size={14} className="shrink-0 text-slate-400" />
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">All Plans</option>
            {planNames.map((name) => (
              <option key={name} value={name.toLowerCase()}>
                {name}
              </option>
            ))}
          </select>

          {/* status filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">All Statuses</option>
            {statusOptions.map((st) => (
              <option key={st} value={st}>
                {cap(st)}
              </option>
            ))}
          </select>

          {/* clear filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <SectionCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <th className="pb-3 pl-1 font-semibold">Organization</th>
                <th className="pb-3 font-semibold">Plan</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 font-semibold text-center">Members</th>
                <th className="hidden pb-3 font-semibold sm:table-cell">Usage</th>
                <th className="hidden pb-3 font-semibold sm:table-cell">Expires</th>
                <th className="hidden pb-3 font-semibold md:table-cell">Payment</th>
                <th className="pb-3 pr-1 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {filtered.map((s) => (
                <SubscriptionRow
                  key={s.id}
                  sub={s}
                  plans={plans}
                  statusOptions={statusOptions}
                  isMenuOpen={openMenuId === s.id}
                  onToggleMenu={() =>
                    setOpenMenuId(openMenuId === s.id ? null : s.id)
                  }
                  onCloseMenu={closeMenu}
                  onPlanChange={(planId) => requestPlanChange(s, planId)}
                  onStatusChange={(st) => requestStatusChange(s, st)}
                  onQuickAction={(action) => requestQuickAction(s, action)}
                />
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="py-14 text-center text-slate-400 dark:text-slate-500"
                  >
                    {hasActiveFilters
                      ? "No subscriptions match your filters."
                      : "No subscriptions found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* results count + pagination */}
        {count > 0 && (
          <div className="border-t border-slate-100 px-1 pt-3 dark:border-slate-700">
            <Pagination
              page={page}
              totalPages={totalPages}
              count={count}
              onPageChange={fetchPage}
            />
          </div>
        )}
      </SectionCard>

      {/* Confirm modal (with CORRECT props) */}
      {confirm && (
        <ConfirmModal
          open={true}
          title={confirm.title}
          body={confirm.body}
          confirmText="Confirm"
          onConfirm={handleManage}
          onClose={() => setConfirm(null)}
          loading={saving}
          variant="warning"
        />
      )}

      {/* Toast */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onDone={() => setToast(null)}
        />
      )}
    </PageContainer>
  );
}

/* -- Table row with portal-based action menu ---------------- */
function SubscriptionRow({
  sub,
  plans,
  statusOptions,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
  onPlanChange,
  onStatusChange,
  onQuickAction,
}) {
  const btnRef = useRef(null);

  return (
    <tr className="group transition hover:bg-slate-50/80 dark:hover:bg-slate-700/30">
      {/* org name */}
      <td className="py-3.5 pl-1 font-medium text-slate-900 dark:text-white">
        <div className="flex items-center gap-2">
          <Building2
            size={14}
            className="shrink-0 text-slate-400 dark:text-slate-500"
          />
          {sub.organization_name || "\u2014"}
        </div>
      </td>

      {/* plan */}
      <td className="py-3.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
          <CreditCard size={10} />
          {sub.plan_name || "Free"}
        </span>
      </td>

      {/* status */}
      <td className="py-3.5">
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            STATUS_STYLES[sub.status] || STATUS_STYLES.inactive
          }`}
        >
          {cap(sub.status) || "Unknown"}
        </span>
      </td>

      {/* members */}
      <td className="py-3.5 text-center">
        <span className="inline-flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300">
          <Users size={12} className="text-slate-400" />
          {sub.member_count != null ? sub.member_count : "\u2014"}
        </span>
      </td>

      {/* usage */}
      <td className="hidden py-3.5 text-xs text-slate-500 dark:text-slate-400 sm:table-cell">
        {sub.usage_info?.is_premium ? (
          <span className="text-green-600 dark:text-green-400 font-medium">Unlimited</span>
        ) : sub.usage_info ? (
          <span>{sub.usage_info.uploads_used}/{sub.usage_info.upload_limit} uploads</span>
        ) : "\u2014"}
      </td>

      {/* expires */}
      <td className="hidden py-3.5 text-xs text-slate-500 dark:text-slate-400 sm:table-cell">
        {sub.expires_at
          ? new Date(sub.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
          : "\u2014"}
      </td>

      {/* latest payment */}
      <td className="hidden py-3.5 text-xs text-slate-500 dark:text-slate-400 md:table-cell">
        {sub.latest_payment ? (
          <span className="capitalize">{sub.latest_payment.status}</span>
        ) : "\u2014"}
      </td>

      {/* actions */}
      <td className="py-3.5 pr-1 text-right">
        <button
          ref={btnRef}
          type="button"
          onClick={onToggleMenu}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
        >
          <MoreHorizontal size={16} />
        </button>

        <RowActionMenu
          triggerRef={btnRef}
          open={isMenuOpen}
          onClose={onCloseMenu}
        >
          <MenuDivider label="Quick Actions" />
          {(sub.plan_name || "").toLowerCase() !== "premium" && (
            <MenuItem icon={Crown} label="Activate Premium" onClick={() => onQuickAction("activate_premium")} />
          )}
          {(sub.plan_name || "").toLowerCase() === "premium" && sub.status === "expired" && (
            <MenuItem icon={RotateCcw} label="Renew Premium" onClick={() => onQuickAction("renew")} />
          )}
          {(sub.plan_name || "").toLowerCase() === "premium" && (
            <MenuItem icon={ArrowDownCircle} label="Downgrade to Free" onClick={() => onQuickAction("downgrade")} />
          )}
          <MenuDivider label="Change Plan" />
          {plans.map((p) => (
            <MenuItem
              key={p.id}
              icon={CreditCard}
              label={p.display_name}
              active={p.id === sub.plan}
              disabled={p.id === sub.plan}
              onClick={() => onPlanChange(p.id)}
            />
          ))}
          <MenuDivider label="Change Status" />
          {statusOptions.map((st) => (
            <MenuItem
              key={st}
              icon={ArrowUpDown}
              label={cap(st)}
              active={st === sub.status}
              disabled={st === sub.status}
              onClick={() => onStatusChange(st)}
            />
          ))}
        </RowActionMenu>
      </td>
    </tr>
  );
}
