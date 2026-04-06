import { useState, useEffect } from "react";
import {
  Send,
  Loader2,
  CheckCircle,
  Mail,
  MessageSquare,
  User,
  Tag,
  AlertTriangle,
  Phone,
  Clock,
  Headphones,
  ExternalLink,
  Building2,
  MapPin,
} from "lucide-react";
import { Link } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import {
  getContactInfo,
  submitContactRequest,
} from "../api/contact";

/* WhatsApp SVG icon */
function WhatsAppIcon({ size = 16, className = "" }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

const INPUT_CLS =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 dark:focus:ring-blue-500/40 focus:border-blue-300 dark:focus:border-blue-500 transition dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500";

const EMPTY_FORM = {
  name: "",
  email: "",
  target_type: "PRODUCT_SUPPORT",
  category: "",
  subject: "",
  message: "",
};

/* ── Tab toggle button group ─────────────────────────────── */
function TabToggle({ tabs, activeTab, onChange }) {
  return (
    <div className="inline-flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-700/50">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
            activeTab === t.value
              ? "bg-white text-slate-800 shadow-sm dark:bg-slate-600 dark:text-white"
              : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

export default function Contact() {
  const { user } = useAuth();

  const [info, setInfo] = useState(null);
  const [infoLoading, setInfoLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("org"); // "org" or "support"

  // Form state
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  // Fetch contact info on mount
  useEffect(() => {
    getContactInfo()
      .then((res) => {
        setInfo(res.data);
        const hasOrg = !!res.data.org_contact;
        if (!hasOrg) {
          setActiveTab("support");
          const cats = res.data.support_categories;
          if (cats?.length) setForm((f) => ({ ...f, target_type: "PRODUCT_SUPPORT", category: cats[0].value }));
        } else {
          setActiveTab("org");
          const cats = res.data.org_categories;
          if (cats?.length) setForm((f) => ({ ...f, target_type: "ORG_ADMIN", category: cats[0].value }));
        }
      })
      .catch(() => {})
      .finally(() => setInfoLoading(false));
  }, []);

  // Pre-fill name/email when user loads
  useEffect(() => {
    if (user) {
      setForm((f) => ({
        ...f,
        name: f.name || user.username || "",
        email: f.email || user.email || "",
      }));
    }
  }, [user]);

  const hasOrgContact = !!info?.org_contact;
  const orgContact = info?.org_contact;
  const support = info?.foulpraisal_support;
  const supportCategories = info?.support_categories || [];
  const orgCategories = info?.org_categories || [];

  const activeCategories = activeTab === "org" ? orgCategories : supportCategories;

  const update = (field) => (e) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const switchTab = (tab) => {
    const targetType = tab === "org" ? "ORG_ADMIN" : "PRODUCT_SUPPORT";
    const cats = tab === "org" ? orgCategories : supportCategories;
    setActiveTab(tab);
    setForm((prev) => ({
      ...prev,
      target_type: targetType,
      category: cats[0]?.value || "",
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const res = await submitContactRequest(form);
      setSuccess(res.data?.detail || "Your message has been sent successfully!");
      setForm((prev) => ({
        ...prev,
        subject: "",
        message: "",
        category: activeCategories[0]?.value || "",
      }));
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        (typeof err.response?.data === "object"
          ? Object.values(err.response.data).flat().join(" ")
          : "Failed to send message. Please try again.");
      setError(detail);
    } finally {
      setSubmitting(false);
    }
  };

  if (infoLoading) {
    return (
      <>
        <Header title="Contact & Support" />
        <div className="flex justify-center py-20">
          <Loader2 size={28} className="animate-spin text-blue-500" />
        </div>
      </>
    );
  }

  // Role-based header titles
  const isOrgAdmin = info?.user_role === "org_admin";
  const isGuest = !user;
  const showTabs = user && hasOrgContact && !isOrgAdmin;

  const headerTitle = isGuest
    ? "Contact Us"
    : isOrgAdmin
    ? "Contact Foulpraisal Support"
    : "Contact & Support";

  const headerDescription = isGuest
    ? "Reach out for support, bug reports, or general enquiries about Foulpraisal."
    : isOrgAdmin
    ? "For platform bugs, billing, subscriptions, or escalations."
    : "Reach out for support or internal enquiries. Choose who to contact below.";

  return (
    <>
      <Header title={headerTitle} />
      <PageContainer className="space-y-6">
        {/* Description */}
        <p className="text-sm text-slate-500 max-w-2xl dark:text-slate-400">{headerDescription}</p>

        {/* Alerts */}
        {success && (
          <div className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/30 px-5 py-4">
            <CheckCircle size={20} className="mt-0.5 text-green-600 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-green-800 dark:text-green-200">{success}</p>
              <p className="text-xs text-green-700 dark:text-green-300 mt-1">
                We'll review it and get back to you soon.{" "}
                {user && (
                  <Link to="/app/request-history" className="font-semibold underline underline-offset-2 hover:text-green-900 dark:hover:text-green-100">
                    View Request History &rarr;
                  </Link>
                )}
              </p>
            </div>
            <button onClick={() => setSuccess("")} className="text-green-400 hover:text-green-600 text-lg leading-none shrink-0">&times;</button>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle size={16} className="shrink-0" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError("")} className="text-red-400 hover:text-red-600 shrink-0">&times;</button>
          </div>
        )}

        {/* Tab toggle (for org members with dual contact channels) */}
        {showTabs && (
          <TabToggle
            tabs={[
              { value: "org", label: "Organization Contact", icon: <Building2 size={16} /> },
              { value: "support", label: "Foulpraisal Support", icon: <Headphones size={16} /> },
            ]}
            activeTab={activeTab}
            onChange={switchTab}
          />
        )}

        {/* ── Organization Contact Tab ── */}
        {activeTab === "org" && showTabs && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px] items-start">
            <ContactForm
              form={form}
              update={update}
              onSubmit={handleSubmit}
              submitting={submitting}
              categories={orgCategories}
              label="Message Your Organization Admin"
              description="For match assignments, access issues, review workflows, or internal coordination."
              accentColor="indigo"
              showNameEmail={false}
            />
            <OrgAdminCard contact={orgContact} />
          </div>
        )}

        {/* ── Foulpraisal Support Tab (or sole view for admin/guest) ── */}
        {(activeTab === "support" || !showTabs) && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px] items-start">
            <ContactForm
              form={form}
              update={update}
              onSubmit={handleSubmit}
              submitting={submitting}
              categories={supportCategories}
              label="Send us a message"
              description="For platform bugs, technical support, feature requests, or account issues."
              accentColor="blue"
              showNameEmail={!user}
            />
            <SupportInfoCard support={support} />
          </div>
        )}

        {/* Cross-link hint for tabbed users */}
        {showTabs && activeTab === "org" && (
          <p className="text-xs text-slate-400 mt-2">
            Need platform help instead?{" "}
            <button type="button" onClick={() => switchTab("support")} className="text-blue-600 hover:text-blue-700 font-semibold underline underline-offset-2">
              Contact Foulpraisal Support
            </button>
          </p>
        )}
        {showTabs && activeTab === "support" && (
          <p className="text-xs text-slate-400 mt-2">
            Need to reach your organization?{" "}
            <button type="button" onClick={() => switchTab("org")} className="text-indigo-600 hover:text-indigo-700 font-semibold underline underline-offset-2">
              Contact Organization Admin
            </button>
          </p>
        )}

        {/* ── My Submitted Requests ── */}
        {user && (
          <div className="flex items-center gap-3 pt-2">
            <Link
              to="/app/request-history"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <MessageSquare size={15} /> View Request History
            </Link>
          </div>
        )}
      </PageContainer>
    </>
  );
}

/* ─── Organization Admin Info Card ──────────────────────────── */

function OrgAdminCard({ contact }) {
  if (!contact) return null;
  return (
    <div className="app-section-card">
      <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-700">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-white">Organization Admin</h3>
        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{contact.organization_name}</p>
      </div>
      <div className="px-5 py-4 space-y-3.5">
        {contact.contact_name && (
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <User size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Admin</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{contact.contact_name}</p>
            </div>
          </div>
        )}
        {contact.contact_email && (
          <a href={`mailto:${contact.contact_email}`} className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 transition">
              <Mail size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Email</p>
              <p className="text-sm font-semibold text-slate-700 truncate group-hover:text-indigo-600 transition dark:text-slate-200">{contact.contact_email}</p>
            </div>
            <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 group-hover:text-indigo-400 transition" />
          </a>
        )}
        {contact.contact_phone && (
          <a href={`tel:${contact.contact_phone}`} className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 transition">
              <Phone size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Phone</p>
              <p className="text-sm font-semibold text-slate-700 truncate group-hover:text-emerald-600 transition dark:text-slate-200">{contact.contact_phone}</p>
            </div>
            <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 group-hover:text-emerald-400 transition" />
          </a>
        )}
        {contact.contact_address && (
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
              <MapPin size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Address</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{contact.contact_address}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Foulpraisal Support Info Card ─────────────────────────── */

function SupportInfoCard({ support }) {
  if (!support) return null;
  return (
    <div className="space-y-5">
      <div className="app-section-card">
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-700">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-white">Foulpraisal Support</h3>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">Reach out directly via any channel</p>
        </div>
        <div className="px-5 py-4 space-y-3.5">
          <a href={`mailto:${support.email}`} className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 transition">
              <Mail size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Email</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate group-hover:text-blue-600 transition">{support.email}</p>
            </div>
            <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 group-hover:text-blue-400 transition" />
          </a>
          <a href={`tel:${support.phone?.replace(/\s/g, "")}`} className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400 transition">
              <Phone size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Phone</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate group-hover:text-emerald-600 transition">{support.phone}</p>
            </div>
            <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 group-hover:text-emerald-400 transition" />
          </a>
          {support.whatsapp && (
            <a
              href={`https://wa.me/${support.whatsapp.replace(/[^0-9]/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 group"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-600 group-hover:bg-green-100 dark:bg-green-900/30 dark:text-green-400 transition">
                <WhatsAppIcon size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">WhatsApp</p>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate group-hover:text-green-600 transition">{support.whatsapp}</p>
              </div>
              <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 group-hover:text-green-400 transition" />
            </a>
          )}
        </div>
      </div>

      <div className="app-section-card">
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center gap-2">
            <Clock size={15} className="text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white">Support Info</h3>
          </div>
          <div className="space-y-2.5">
            <div className="flex items-start gap-2.5">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0" />
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Response time:</span> Usually within 24–48 hours
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0" />
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Best for bug reports, technical support, and feature feedback
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0" />
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                For urgent issues, use{" "}
                {support?.whatsapp && (
                  <>
                    <a
                      href={`https://wa.me/${support.whatsapp.replace(/[^0-9]/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-green-600 hover:text-green-700 underline underline-offset-2"
                    >
                      WhatsApp
                    </a>{" "}
                    or{" "}
                  </>
                )}
                <a
                  href={`tel:${support?.phone?.replace(/\s/g, "")}`}
                  className="font-semibold text-emerald-600 hover:text-emerald-700 underline underline-offset-2"
                >
                  phone
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Reusable Contact Form ─────────────────────────────────── */

function ContactForm({
  form,
  update,
  onSubmit,
  submitting,
  categories,
  label,
  description,
  accentColor = "blue",
  showNameEmail,
}) {
  const { user } = useAuth();
  const renderNameEmail = showNameEmail || !user;

  const btnBg =
    accentColor === "indigo"
      ? "bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 shadow-indigo-600/20"
      : "bg-blue-600 hover:bg-blue-700 active:bg-blue-800 shadow-blue-600/20";

  return (
    <form onSubmit={onSubmit} className="app-section-card">
      <div className="border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-slate-700">
        <h3 className="text-base font-semibold text-slate-800 dark:text-white">{label}</h3>
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{description}</p>
      </div>

      <div className="px-5 py-5 sm:px-6 space-y-5">
        {renderNameEmail && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <User size={12} className="text-slate-400" /> Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={update("name")}
                className={INPUT_CLS}
                placeholder="Your full name"
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Mail size={12} className="text-slate-400" /> Email *
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={update("email")}
                className={INPUT_CLS}
                placeholder="you@example.com"
              />
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Tag size={12} className="text-slate-400" /> Category
            </label>
            <select value={form.category} onChange={update("category")} className={INPUT_CLS}>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <MessageSquare size={12} className="text-slate-400" /> Subject *
            </label>
            <input
              type="text"
              required
              value={form.subject}
              onChange={update("subject")}
              className={INPUT_CLS}
              placeholder="What is this about?"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <MessageSquare size={12} className="text-slate-400" /> Message *
          </label>
          <textarea
            required
            rows={6}
            value={form.message}
            onChange={update("message")}
            className={`${INPUT_CLS} resize-none`}
            placeholder="Describe your question, issue, or suggestion in detail..."
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <p className="hidden sm:block text-[11px] text-slate-400 dark:text-slate-500">We typically respond within 24–48 hours.</p>
          <button
            type="submit"
            disabled={submitting}
            className={`inline-flex items-center gap-2 rounded-xl ${btnBg} px-7 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50 transition`}
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {submitting ? "Sending..." : "Send Message"}
          </button>
        </div>
      </div>
    </form>
  );
}
