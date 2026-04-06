import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { CreditCard, Check, Zap, Clock, Crown, Shield, AlertTriangle, Download, FileText, Lock, RefreshCw } from "lucide-react";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import {
  getMySubscription, listPlans, getSubscriptionHistory,
  initiatePayment, getPaymentHistory, getInvoices, downloadInvoice,
  cancelSubscription,
  toggleAutoRenew,
} from "../api/organization";
import { PageContainer, SectionCard, Pagination } from "../components/ui";

/* Map codenames to user-friendly labels */
const FEATURE_LABELS = {
  basic_dashboard: "Dashboard",
  basic_match_upload: "Upload Videos",
  basic_analysis: "Match Analysis",
  limited_review_history: "Review History",
  full_dashboard: "Full Dashboard",
  full_match_upload: "Unlimited Uploads",
  full_analysis: "Advanced Analysis",
  review_workflow: "Foul Review Workflow",
  member_management: "Team Management",
  advanced_analytics: "Advanced Analytics",
  foul_review: "AI Foul Review",
};

/* Curated feature bullets for plan comparison cards */
const FREE_PLAN_BULLETS = [
  "5 uploads / month",
  "5 analysis runs / month",
  "Basic dashboard",
  "Match analysis",
  "Team access",
];
const PREMIUM_PLAN_BULLETS = [
  "Unlimited uploads & analysis",
  "AI foul detection & review",
  "Advanced analytics & heatmaps",
  "Full team management",
  "Live mode & streaming",
  "Priority support",
];

/* Features that are premium-only (shown as locked for free orgs) */
const PREMIUM_ONLY_FEATURES = [
  { codename: "foul_review", label: "AI Foul Review", description: "Automated foul detection and review workflow" },
  { codename: "advanced_analytics", label: "Advanced Analytics", description: "Deep analytics, heatmaps, and performance metrics" },
  { codename: "member_management", label: "Member Management", description: "Invite and manage team members with role-based access" },
  { codename: "review_workflow", label: "Review Workflow", description: "Full incident review workflow with evidence tools" },
];

function featureLabel(codename) {
  return FEATURE_LABELS[codename] || codename.replace(/_/g, " ");
}

const PAYMENT_STATUS_BADGE = {
  completed: "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  initiated: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  pending: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  failed: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  canceled: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-400",
  expired: "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
  refunded: "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
};

function cap(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/** Humanize snake_case action labels for plan history. */
function humanAction(raw) {
  if (!raw) return "";
  return raw.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

const HIST_PAGE_SIZE = 5;

export default function Subscription() {
  const { user } = useAuth();
  const { hasPermission } = useAccess();
  const location = useLocation();
  const lockedFeature = location.state?.lockedFeature;
  const [subscription, setSubscription] = useState(null);
  const [plans, setPlans] = useState([]);
  const [history, setHistory] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");
  const [histPage, setHistPage] = useState(1);
  const [histTotalPages, setHistTotalPages] = useState(1);
  const [histCount, setHistCount] = useState(0);
  const [payPage, setPayPage] = useState(1);
  const [payTotalPages, setPayTotalPages] = useState(1);
  const [payCount, setPayCount] = useState(0);
  const [invoices, setInvoices] = useState([]);
  const [invPage, setInvPage] = useState(1);
  const [invTotalPages, setInvTotalPages] = useState(1);
  const [invCount, setInvCount] = useState(0);
  const [downloadingInv, setDownloadingInv] = useState(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [togglingRenew, setTogglingRenew] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [subRes, plansRes, histRes, payRes, invRes] = await Promise.all([
          getMySubscription().catch(() => ({ data: null })),
          listPlans().catch(() => ({ data: [] })),
          getSubscriptionHistory({ page: 1, page_size: HIST_PAGE_SIZE }).catch(() => ({ data: { results: [], total_pages: 1, count: 0 } })),
          getPaymentHistory({ page: 1, page_size: HIST_PAGE_SIZE }).catch(() => ({ data: { results: [], total_pages: 1, count: 0 } })),
          getInvoices({ page: 1, page_size: HIST_PAGE_SIZE }).catch(() => ({ data: { results: [], total_pages: 1, count: 0 } })),
        ]);
        setSubscription(subRes.data);
        setPlans(plansRes.data);
        const hd = histRes.data;
        setHistory(Array.isArray(hd) ? hd : hd?.results || []);
        setHistTotalPages(hd?.total_pages || 1);
        setHistCount(hd?.count || (Array.isArray(hd) ? hd.length : 0));
        const pd = payRes.data;
        setPayments(Array.isArray(pd) ? pd : pd?.results || []);
        setPayTotalPages(pd?.total_pages || 1);
        setPayCount(pd?.count || (Array.isArray(pd) ? pd.length : 0));
        const id = invRes.data;
        setInvoices(Array.isArray(id) ? id : id?.results || []);
        setInvTotalPages(id?.total_pages || 1);
        setInvCount(id?.count || (Array.isArray(id) ? id.length : 0));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleUpgrade = async () => {
    setPaying(true);
    setPayError("");
    try {
      const { data } = await initiatePayment();
      if (data.payment_url) {
        window.location.href = data.payment_url;
      } else {
        setPayError("No payment URL received. Please try again.");
        setPaying(false);
      }
    } catch (err) {
      setPayError(err?.response?.data?.detail || "Failed to initiate payment.");
      setPaying(false);
    }
  };

  const fetchPayPage = async (p) => {
    const { data } = await getPaymentHistory({ page: p, page_size: HIST_PAGE_SIZE });
    setPayments(data.results || []);
    setPayTotalPages(data.total_pages || 1);
    setPayCount(data.count || 0);
    setPayPage(data.page || p);
  };

  const fetchHistPage = async (p) => {
    const { data } = await getSubscriptionHistory({ page: p, page_size: HIST_PAGE_SIZE });
    setHistory(data.results || []);
    setHistTotalPages(data.total_pages || 1);
    setHistCount(data.count || 0);
    setHistPage(data.page || p);
  };

  const fetchInvPage = async (p) => {
    const { data } = await getInvoices({ page: p, page_size: HIST_PAGE_SIZE });
    setInvoices(data.results || []);
    setInvTotalPages(data.total_pages || 1);
    setInvCount(data.count || 0);
    setInvPage(data.page || p);
  };

  const handleCancel = async () => {
    setCancelling(true);
    setCancelError("");
    try {
      await cancelSubscription();
      setCancelConfirm(false);
      // Refresh subscription data
      const { data } = await getMySubscription().catch(() => ({ data: null }));
      setSubscription(data);
    } catch (err) {
      setCancelError(err?.response?.data?.detail || "Failed to cancel subscription.");
    } finally {
      setCancelling(false);
    }
  };

  const handleToggleAutoRenew = async () => {
    setTogglingRenew(true);
    try {
      const { data } = await toggleAutoRenew(!subscription?.auto_renew);
      setSubscription(data);
    } catch {
      // silent
    } finally {
      setTogglingRenew(false);
    }
  };

  const handleDownloadInvoice = async (inv) => {
    setDownloadingInv(inv.id);
    try {
      const { data } = await downloadInvoice(inv.id);
      const url = window.URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${inv.invoice_number}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      // silent fail
    } finally {
      setDownloadingInv(null);
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <div className="flex justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  const currentPlanName = subscription?.plan_name || "Free";
  const currentFeatures = subscription?.plan_features || [];
  const isPremiumActive = currentPlanName.toLowerCase() === "premium" && subscription?.status === "active";
  const isPendingRenewal = subscription?.status === "pending_renewal";
  const isExpired = subscription?.status === "expired";
  const premiumPlan = plans.find((p) => p.name === "premium");
  const premiumPrice = premiumPlan ? Number(premiumPlan.price) : 0;

  return (
    <PageContainer className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Subscription</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage your organization&apos;s plan and billing
        </p>
      </div>

      {/* Locked feature redirect banner */}
      {lockedFeature && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
          <Crown size={20} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Premium Feature Required
            </p>
            <p className="mt-0.5 text-sm text-amber-700 dark:text-amber-400">
              <strong>{featureLabel(lockedFeature)}</strong> requires a Premium subscription.
              Upgrade below to unlock this feature.
            </p>
          </div>
        </div>
      )}

      {/* Pending Renewal — Khalti Payment Required Banner */}
      {isPendingRenewal && hasPermission("subscription.manage") && (
        <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 to-orange-50 p-5 dark:border-amber-600 dark:from-amber-900/20 dark:to-orange-900/20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
                <Clock size={20} className="text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-amber-900 dark:text-amber-200">
                  Renewal Payment Required
                </h3>
                <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                  Your Premium subscription has expired. Pay via Khalti to renew.
                  {subscription?.renewal_grace_until && (
                    <> Premium features remain active until{" "}
                      <strong>{new Date(subscription.renewal_grace_until).toLocaleString()}</strong>.
                    </>
                  )}
                </p>
              </div>
            </div>
            <button
              onClick={handleUpgrade}
              disabled={paying}
              className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-amber-600 disabled:opacity-50"
            >
              {paying ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Redirecting to Khalti...
                </>
              ) : (
                <>
                  <CreditCard size={16} />
                  Pay Now — Rs. {premiumPrice.toLocaleString()}
                </>
              )}
            </button>
          </div>
          {payError && <p className="mt-2 text-xs text-red-600">{payError}</p>}
        </div>
      )}

      {/* Current Plan Card */}
      <SectionCard>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
              isPremiumActive ? "bg-amber-100 dark:bg-amber-900/30" : "bg-blue-100 dark:bg-blue-900/30"
            }`}>
              {isPremiumActive ? (
                <Crown size={28} className="text-amber-600 dark:text-amber-400" />
              ) : (
                <CreditCard size={28} className="text-blue-600 dark:text-blue-400" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">{currentPlanName}</h3>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  isPremiumActive
                    ? "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300"
                    : isPendingRenewal
                    ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                    : isExpired
                    ? "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-400"
                }`}>
                  {isPendingRenewal ? "Renewal Required" : cap(subscription?.status || "active")}
                </span>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {user?.organization_name}
                {subscription?.expires_at && !isPendingRenewal && (
                  <> &middot; {isPremiumActive ? "Expires" : "Expired"}: {new Date(subscription.expires_at).toLocaleDateString()}</>
                )}
                {isPendingRenewal && subscription?.renewal_grace_until && (
                  <> &middot; Grace until: {new Date(subscription.renewal_grace_until).toLocaleDateString()}</>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Plan summary */}
        {isPremiumActive && (
          <p className="mt-3 text-sm text-green-600 dark:text-green-400 font-medium">
            All features unlocked — unlimited uploads, AI foul review, advanced analytics, live mode
          </p>
        )}
        {isPendingRenewal && (
          <p className="mt-3 text-sm text-amber-600 dark:text-amber-400 font-medium">
            Premium features active during grace period — complete Khalti payment to renew
          </p>
        )}
        {!isPremiumActive && !isPendingRenewal && !isExpired && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            5 uploads &amp; 5 analysis runs per month — upgrade to Premium for full access
          </p>
        )}

        {/* Expired warning */}
        {isExpired && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3 dark:border-orange-800 dark:bg-orange-900/20">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-orange-600 dark:text-orange-400" />
            <p className="text-sm text-orange-800 dark:text-orange-300">
              Your Premium subscription has expired. Renew to regain premium features.
            </p>
          </div>
        )}

        {/* Usage Info (Free plan) */}
        {subscription?.usage_info && !subscription.usage_info.is_premium && (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">Uploads This Month</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {subscription.usage_info.uploads_used} / {subscription.usage_info.upload_limit}
              </p>
              {subscription.usage_info.reset_date && (
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  Resets {new Date(subscription.usage_info.reset_date).toLocaleDateString()}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">Analysis Runs This Month</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {subscription.usage_info.analysis_runs_used ?? 0} / {subscription.usage_info.analysis_limit ?? 5}
              </p>
              {subscription.usage_info.reset_date && (
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  Resets {new Date(subscription.usage_info.reset_date).toLocaleDateString()}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide">Pipeline</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Basic</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Detection + Tracking only</p>
            </div>
          </div>
        )}

        {/* Usage Info (Premium plan) */}
        {subscription?.usage_info && subscription.usage_info.is_premium && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10 p-3">
              <p className="text-xs font-medium text-green-600 dark:text-green-400 uppercase tracking-wide">Uploads</p>
              <p className="mt-1 text-lg font-bold text-green-700 dark:text-green-300">Unlimited</p>
            </div>
            <div className="rounded-xl border border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10 p-3">
              <p className="text-xs font-medium text-green-600 dark:text-green-400 uppercase tracking-wide">Pipeline</p>
              <p className="mt-1 text-lg font-bold text-green-700 dark:text-green-300">Full</p>
              <p className="text-xs text-green-600 dark:text-green-500 mt-0.5">Foul Detection + Analytics</p>
            </div>
          </div>
        )}
      </SectionCard>

      {/* Locked Features (Free plan only) */}
      {!isPremiumActive && (
        <SectionCard>
          <h2 className="mb-3 text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock size={18} className="text-amber-500" /> Premium Features
          </h2>
          <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
            Upgrade to Premium to unlock these features for your organization.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PREMIUM_ONLY_FEATURES.map((f) => {
              const isUnlocked = currentFeatures.includes(f.codename);
              return (
                <div
                  key={f.codename}
                  className={`rounded-xl border p-4 ${
                    isUnlocked
                      ? "border-green-200 bg-green-50/50 dark:border-green-800 dark:bg-green-900/10"
                      : "border-slate-200 bg-slate-50/50 dark:border-slate-700 dark:bg-slate-800/50"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    {isUnlocked ? (
                      <Check size={14} className="text-green-500 shrink-0" />
                    ) : (
                      <Lock size={14} className="text-slate-400 shrink-0" />
                    )}
                    <span className={`text-sm font-semibold ${
                      isUnlocked ? "text-green-700 dark:text-green-300" : "text-slate-700 dark:text-slate-300"
                    }`}>
                      {f.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 ml-6">{f.description}</p>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {/* Plan Comparison */}
      <div>
        <h2 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">Available Plans</h2>
        <div className="grid gap-6 md:grid-cols-2">
          {plans.map((plan) => {
            const isCurrent = subscription?.plan === plan.id;
            const isPremium = plan.name === "premium";
            return (
              <div
                key={plan.id}
                className={`relative rounded-2xl border-2 p-6 transition ${
                  isCurrent
                    ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/20"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                }`}
              >
                {isPremium && (
                  <div className="absolute -top-3 right-4">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-white shadow-sm">
                      <Crown size={12} /> Recommended
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">{plan.display_name}</h3>
                    {isPremium && (
                      <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                        Rs. {Number(plan.price).toLocaleString()}<span className="text-sm font-normal text-slate-500">/year</span>
                      </p>
                    )}
                    {!isPremium && (
                      <p className="mt-1 text-2xl font-extrabold text-green-600 dark:text-green-400">Free</p>
                    )}
                  </div>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white">
                      <Zap size={12} /> Current
                    </span>
                  )}
                </div>

                <ul className="mt-4 space-y-2">
                  {(isPremium ? PREMIUM_PLAN_BULLETS : FREE_PLAN_BULLETS).map((label) => (
                    <li key={label} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                      <Check size={14} className="text-green-500 shrink-0" />
                      {label}
                    </li>
                  ))}
                </ul>

                {/* Upgrade button for Premium */}
                {isPremium && !isCurrent && hasPermission("subscription.manage") && (
                  <div className="mt-5">
                    <button
                      onClick={handleUpgrade}
                      disabled={paying}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-white shadow transition hover:bg-amber-600 disabled:opacity-50"
                    >
                      {paying ? (
                        <>
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          Redirecting to Khalti...
                        </>
                      ) : (
                        <>
                          <Crown size={16} />
                          Upgrade to Premium — Rs. {Number(plan.price).toLocaleString()}/year
                        </>
                      )}
                    </button>
                    {payError && (
                      <p className="mt-2 text-xs text-red-500">{payError}</p>
                    )}
                  </div>
                )}

                {/* Renew button if expired */}
                {isPremium && isCurrent && isExpired && hasPermission("subscription.manage") && (
                  <div className="mt-5">
                    <button
                      onClick={handleUpgrade}
                      disabled={paying}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 text-sm font-bold text-white shadow transition hover:bg-green-700 disabled:opacity-50"
                    >
                      {paying ? (
                        <>
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          Redirecting to Khalti...
                        </>
                      ) : (
                        <>
                          <Shield size={16} />
                          Renew Premium — Rs. {Number(plan.price).toLocaleString()}/year
                        </>
                      )}
                    </button>
                    {payError && (
                      <p className="mt-2 text-xs text-red-500">{payError}</p>
                    )}
                  </div>
                )}

                {/* Pending renewal — Pay via Khalti */}
                {isPremium && isCurrent && isPendingRenewal && hasPermission("subscription.manage") && (
                  <div className="mt-5 space-y-3">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-900/20">
                      <p className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-300">
                        <Clock size={16} />
                        Grace period — pay via Khalti to renew
                        {subscription?.renewal_grace_until && (
                          <span className="ml-1 text-xs font-normal">
                            (until {new Date(subscription.renewal_grace_until).toLocaleString()})
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      onClick={handleUpgrade}
                      disabled={paying}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-white shadow transition hover:bg-amber-600 disabled:opacity-50"
                    >
                      {paying ? (
                        <>
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          Redirecting to Khalti...
                        </>
                      ) : (
                        <>
                          <CreditCard size={16} />
                          Pay Now via Khalti — Rs. {Number(plan.price).toLocaleString()}/year
                        </>
                      )}
                    </button>
                    {payError && <p className="mt-2 text-xs text-red-500">{payError}</p>}
                  </div>
                )}

                {/* Already premium and active */}
                {isPremium && isCurrent && isPremiumActive && (
                  <div className="mt-5 space-y-3">
                    <div className="rounded-xl border border-green-200 bg-green-50 p-3 dark:border-green-800 dark:bg-green-900/20">
                      <p className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-green-300">
                        <Check size={16} />
                        Premium active until {subscription?.expires_at ? new Date(subscription.expires_at).toLocaleString() : "N/A"}
                      </p>
                    </div>

                    {/* Auto-renew toggle */}
                    {hasPermission("subscription.manage") && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                        <div className="flex items-center gap-2">
                          <RefreshCw size={14} className="text-slate-400" />
                          <div>
                            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Auto-Renew</p>
                            <p className="text-xs text-slate-400 dark:text-slate-500">
                              {subscription?.auto_renew
                                ? "You'll receive a Khalti payment link when subscription expires"
                                : "Subscription will expire and downgrade to Free"}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={handleToggleAutoRenew}
                          disabled={togglingRenew}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out disabled:opacity-50 ${
                            subscription?.auto_renew
                              ? "bg-green-500"
                              : "bg-slate-300 dark:bg-slate-600"
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              subscription?.auto_renew ? "translate-x-5" : "translate-x-0.5"
                            } mt-0.5`}
                          />
                        </button>
                      </div>
                    )}

                    {hasPermission("subscription.manage") && (
                      <button
                        onClick={() => setCancelConfirm(true)}
                        className="text-xs font-medium text-slate-400 hover:text-red-500 dark:text-slate-500 dark:hover:text-red-400 transition"
                      >
                        Cancel subscription
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Cancel Confirmation Modal */}
      {cancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 p-6 shadow-xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
                <AlertTriangle size={20} className="text-red-600 dark:text-red-400" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Cancel Subscription</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">
              Are you sure you want to cancel your Premium subscription? Your organization will be downgraded to the Free plan immediately.
            </p>
            <ul className="mb-4 space-y-1 text-xs text-slate-500 dark:text-slate-400">
              <li>- Upload limit reduced to 5/month</li>
              <li>- Advanced features will be locked</li>
              <li>- Non-admin members will lose access to most pages</li>
            </ul>
            {cancelError && <p className="mb-3 text-xs text-red-500">{cancelError}</p>}
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => { setCancelConfirm(false); setCancelError(""); }}
                className="rounded-xl border border-slate-200 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                Keep Premium
              </button>
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50 transition"
              >
                {cancelling ? "Cancelling..." : "Yes, Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment History */}
      {payments.length > 0 && (
        <SectionCard title="Payment History">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="pb-3 font-semibold">Order</th>
                  <th className="pb-3 font-semibold">Amount</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Gateway</th>
                  <th className="pb-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="py-3 font-medium text-slate-900 dark:text-white text-xs">
                      {p.purchase_order_id}
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">
                      Rs. {(p.amount / 100).toLocaleString()}
                    </td>
                    <td className="py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        PAYMENT_STATUS_BADGE[p.status] || PAYMENT_STATUS_BADGE.failed
                      }`}>
                        {cap(p.status)}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-slate-500 dark:text-slate-400 capitalize">{p.gateway}</td>
                    <td className="py-3 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(p.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={payPage}
            totalPages={payTotalPages}
            count={payCount}
            onPageChange={fetchPayPage}
            className="mt-4"
          />
        </SectionCard>
      )}

      {/* Invoice History */}
      <SectionCard title="Invoice History">
        {invoices.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <FileText size={32} className="mb-3 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">No invoices yet</p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              Invoices are generated automatically when you purchase or renew a subscription.
            </p>
          </div>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="pb-3 font-semibold">Invoice</th>
                  <th className="pb-3 font-semibold">Plan</th>
                  <th className="pb-3 font-semibold">Amount</th>
                  <th className="pb-3 font-semibold">Period</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Issued</th>
                  <th className="pb-3 font-semibold"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="py-3 font-medium text-slate-900 dark:text-white text-xs">
                      <span className="inline-flex items-center gap-1">
                        <FileText size={12} className="text-slate-400" />
                        {inv.invoice_number}
                      </span>
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{inv.plan_name}</td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{inv.amount_display}</td>
                    <td className="py-3 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(inv.subscription_start).toLocaleDateString()} — {new Date(inv.subscription_end).toLocaleDateString()}
                    </td>
                    <td className="py-3">
                      <span className="rounded-full bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300 px-2 py-0.5 text-xs font-semibold">
                        {cap(inv.status)}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(inv.issued_at).toLocaleDateString()}
                    </td>
                    <td className="py-3">
                      {inv.has_pdf && (
                        <button
                          onClick={() => handleDownloadInvoice(inv)}
                          disabled={downloadingInv === inv.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 transition disabled:opacity-50"
                        >
                          <Download size={12} />
                          {downloadingInv === inv.id ? "..." : "PDF"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={invPage}
            totalPages={invTotalPages}
            count={invCount}
            onPageChange={fetchInvPage}
            className="mt-4"
          />
          </>
        )}
      </SectionCard>

      {/* Plan History */}
      {history.length > 0 && (
        <SectionCard title="Plan History">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="pb-3 font-semibold">Action</th>
                  <th className="pb-3 font-semibold">Plan</th>
                  <th className="pb-3 font-semibold">Changed By</th>
                  <th className="pb-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="py-3 font-medium text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} className="text-slate-400" />
                        {humanAction(h.action)}
                      </span>
                    </td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{h.plan_name}</td>
                    <td className="py-3 text-slate-500 dark:text-slate-400">{h.changed_by_username}</td>
                    <td className="py-3 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(h.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={histPage}
            totalPages={histTotalPages}
            count={histCount}
            onPageChange={fetchHistPage}
            className="mt-4"
          />
        </SectionCard>
      )}
    </PageContainer>
  );
}
