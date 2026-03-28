import { useState, useEffect, useCallback } from "react";
import {
  Receipt, Download, FileText, Search, DollarSign, TrendingUp,
  CreditCard, Loader2,
} from "lucide-react";
import { getOwnerBilling, getOwnerInvoices, downloadOwnerInvoice } from "../../api/organization";
import { PageContainer, SectionCard, Pagination } from "../../components/ui";

const STATUS_STYLES = {
  paid: "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  void: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

/* -- Stat card ------------------------------------------------ */
function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-700 dark:bg-slate-800">
      <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${accent}`}>
        <Icon size={18} />
      </div>
      <div>
        <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{value}</p>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      </div>
    </div>
  );
}

/* -- Main component ------------------------------------------- */
export default function OwnerBilling() {
  const [overview, setOverview] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [downloading, setDownloading] = useState(null);

  /* fetch overview */
  useEffect(() => {
    getOwnerBilling()
      .then((r) => setOverview(r.data))
      .catch(() => {});
  }, []);

  /* fetch invoices */
  const fetchInvoices = useCallback(() => {
    setLoading(true);
    const params = { page };
    if (search) params.search = search;
    if (statusFilter !== "all") params.status = statusFilter;

    getOwnerInvoices(params)
      .then((r) => {
        setInvoices(r.data.results);
        setTotalPages(r.data.total_pages);
        setCount(r.data.count);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search, statusFilter]);

  useEffect(() => { fetchInvoices(); }, [fetchInvoices]);

  /* reset page on filter change */
  useEffect(() => { setPage(1); }, [search, statusFilter]);

  /* download */
  const handleDownload = async (id, invoiceNumber) => {
    setDownloading(id);
    try {
      const res = await downloadOwnerInvoice(id);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoiceNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      /* silently ignore */
    } finally {
      setDownloading(null);
    }
  };

  /* ---- loading skeleton ---- */
  if (!overview) {
    return (
      <PageContainer>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="space-y-6">
      {/* header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Billing & Invoices</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Revenue overview and invoice management across all organizations
        </p>
      </div>

      {/* stats row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          icon={Receipt}
          label="Total Invoices"
          value={overview.total_invoices}
          accent="bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300"
        />
        <StatCard
          icon={DollarSign}
          label="Total Revenue"
          value={overview.total_revenue}
          accent="bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-300"
        />
        <StatCard
          icon={CreditCard}
          label="Completed Payments"
          value={overview.total_completed_payments}
          accent="bg-purple-100 text-purple-600 dark:bg-purple-900/40 dark:text-purple-300"
        />
      </div>

      {/* recent invoices summary */}
      {overview.recent_invoices.length > 0 && (
        <SectionCard>
          <h2 className="px-5 pt-4 text-sm font-semibold text-slate-700 dark:text-slate-300">
            Recent Invoices
          </h2>
          <div className="divide-y divide-slate-100 px-5 pb-3 pt-2 dark:divide-slate-700">
            {overview.recent_invoices.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="flex items-center gap-3">
                  <FileText size={14} className="text-slate-400" />
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {inv.invoice_number}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">{inv.organization_name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-600 dark:text-slate-300">{inv.amount_display}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[inv.status] || ""}`}>
                    {cap(inv.status)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search invoices…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-blue-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
        >
          <option value="all">All Status</option>
          <option value="paid">Paid</option>
          <option value="void">Void</option>
        </select>
      </div>

      {/* invoice table */}
      <SectionCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-5 py-3">Invoice #</th>
                <th className="px-5 py-3">Organization</th>
                <th className="px-5 py-3">Plan</th>
                <th className="px-5 py-3">Amount</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-600" />
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    No invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {inv.invoice_number}
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                      {inv.organization_name}
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{inv.plan_name}</td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{inv.amount_display}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[inv.status] || ""}`}>
                        {cap(inv.status)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500 dark:text-slate-400">
                      {new Date(inv.issued_at).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {inv.has_pdf && (
                        <button
                          onClick={() => handleDownload(inv.id, inv.invoice_number)}
                          disabled={downloading === inv.id}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30"
                        >
                          {downloading === inv.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Download size={13} />
                          )}
                          PDF
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 dark:border-slate-700">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {count} invoice{count !== 1 ? "s" : ""}
            </span>
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        )}
      </SectionCard>
    </PageContainer>
  );
}
