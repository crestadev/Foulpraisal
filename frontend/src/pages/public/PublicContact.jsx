/**
 * PublicContact — Org-scoped public contact page.
 * Two-column glass layout matching public page design language.
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Mail, Phone, MapPin, Send, CheckCircle, AlertTriangle,
  MessageSquare, User, Tag, ExternalLink, Headphones, Building2,
} from "lucide-react";
import { getPublicOrgContact, submitPublicOrgContact } from "../../api/publicApi";
import usePublicOrg from "../../contexts/PublicOrgContext";

const GLASS = "rounded-2xl border border-slate-200/60 bg-white/85 shadow-lg shadow-black/[0.06] backdrop-blur-xl dark:border-slate-700/60 dark:bg-slate-900/85 dark:shadow-black/25";
const GLASS_SM = "rounded-xl border border-slate-200/60 bg-white/80 shadow-sm backdrop-blur-xl dark:border-slate-700/60 dark:bg-slate-900/80";

const INPUT_CLS =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 transition dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-blue-500";
const INPUT_ERR =
  "w-full rounded-lg border border-red-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-400/20 transition dark:border-red-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500";

const INITIAL = { name: "", email: "", subject: "", category: "", message: "" };

export default function PublicContact() {
  const { orgSlug, org } = usePublicOrg();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!orgSlug) return;
    getPublicOrgContact(orgSlug)
      .then((r) => setInfo(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [orgSlug]);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const res = await submitPublicOrgContact(orgSlug, form);
      setSuccess(res.data?.detail || "Your message has been sent successfully!");
      setForm((prev) => ({ ...prev, subject: "", message: "", category: "" }));
    } catch (err) {
      if (err.response?.data?.detail) {
        setError(err.response.data.detail);
      } else if (err.response?.data && typeof err.response.data === "object") {
        setErrors(err.response.data);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!orgSlug) return null;

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  const categories = info?.categories || [];
  const hasContactInfo = info?.contact_email || info?.contact_phone || info?.contact_address;

  return (
    <div className="space-y-8">
      {/* ── Hero ── */}
      <section className="pt-4 sm:pt-8">
        <div className="flex items-center gap-4">
          {org?.logo_url ? (
            <img src={org.logo_url} alt="" className="h-14 w-14 rounded-2xl object-cover shadow-lg shadow-black/10 ring-2 ring-white/50 dark:ring-slate-700/50 sm:h-16 sm:w-16" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100/80 text-indigo-600 shadow-lg shadow-black/10 dark:bg-indigo-900/40 dark:text-indigo-400 sm:h-16 sm:w-16">
              <Building2 size={28} />
            </span>
          )}
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)] sm:text-3xl">
              Contact {org?.name || "Organization"}
            </h1>
            <p className="mt-1 text-sm font-medium text-slate-600 [text-shadow:_0_1px_4px_rgb(255_255_255_/_50%)] dark:text-white/70 dark:[text-shadow:_0_1px_4px_rgb(0_0_0_/_30%)]">
              Have a question or need help? We'd love to hear from you.
            </p>
          </div>
        </div>
      </section>

      {/* ── Alerts ── */}
      {success && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200/60 bg-white/90 px-5 py-4 backdrop-blur-xl dark:border-emerald-700/60 dark:bg-slate-900/90">
          <CheckCircle size={20} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">{success}</p>
            <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-300">We'll review it and get back to you soon.</p>
          </div>
          <button onClick={() => setSuccess("")} className="shrink-0 text-lg leading-none text-emerald-400 hover:text-emerald-600">&times;</button>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200/60 bg-white/90 px-4 py-3 text-sm text-red-700 backdrop-blur-xl dark:border-red-700/60 dark:bg-slate-900/90 dark:text-red-300">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError("")} className="shrink-0 text-red-400 hover:text-red-600">&times;</button>
        </div>
      )}

      {/* ── Main Grid: Form + Sidebar ── */}
      <div className={`grid grid-cols-1 gap-6 items-start ${hasContactInfo ? "xl:grid-cols-[1fr_340px]" : ""}`}>
        {/* Contact Form */}
        <form onSubmit={handleSubmit} className={GLASS}>
          <div className="border-b border-slate-200/30 px-5 py-4 dark:border-slate-700/30 sm:px-6">
            <h3 className="text-lg font-bold text-slate-800 dark:text-white">Message {org?.name || "Organization"}</h3>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              For match assignments, access issues, review workflows, or internal coordination.
            </p>
          </div>

          <div className="space-y-5 px-5 py-5 sm:px-6">
            {/* Name + Email */}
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
                  className={errors.name ? INPUT_ERR : INPUT_CLS}
                  placeholder="Your full name"
                />
                {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name}</p>}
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
                  className={errors.email ? INPUT_ERR : INPUT_CLS}
                  placeholder="you@example.com"
                />
                {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email}</p>}
              </div>
            </div>

            {/* Category + Subject */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Tag size={12} className="text-slate-400" /> Category
                </label>
                <select value={form.category} onChange={update("category")} className={errors.category ? INPUT_ERR : INPUT_CLS}>
                  <option value="">Select category</option>
                  {categories.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                {errors.category && <p className="mt-1 text-xs text-red-500">{errors.category}</p>}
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
                  className={errors.subject ? INPUT_ERR : INPUT_CLS}
                  placeholder="What is this about?"
                />
                {errors.subject && <p className="mt-1 text-xs text-red-500">{errors.subject}</p>}
              </div>
            </div>

            {/* Message */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <MessageSquare size={12} className="text-slate-400" /> Message *
              </label>
              <textarea
                required
                rows={6}
                value={form.message}
                onChange={update("message")}
                className={`${errors.message ? INPUT_ERR : INPUT_CLS} resize-none`}
                placeholder="Describe your question, issue, or suggestion in detail..."
              />
              {errors.message && <p className="mt-1 text-xs text-red-500">{errors.message}</p>}
            </div>

            {/* Submit */}
            <div className="flex items-center justify-between gap-4 pt-1">
              <p className="hidden text-[11px] text-slate-400 dark:text-slate-500 sm:block">We typically respond within 24–48 hours.</p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-7 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all hover:bg-indigo-500 hover:shadow-xl hover:shadow-indigo-600/30 active:scale-[0.97] disabled:opacity-50"
              >
                <Send size={15} />
                {submitting ? "Sending..." : "Send Message"}
              </button>
            </div>
          </div>
        </form>

        {/* ── Sidebar: Org Contact Info ── */}
        {hasContactInfo && (
          <div className="space-y-4">
            <div className={GLASS}>
              <div className="border-b border-slate-200/30 px-5 py-4 dark:border-slate-700/30">
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">Organization Admin</h3>
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{org?.name || "Organization"}</p>
              </div>
              <div className="space-y-3.5 px-5 py-4">
                {info?.contact_email && (
                  <a href={`mailto:${info.contact_email}`} className="group flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100/60 text-indigo-600 transition group-hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400">
                      <Mail size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-400 dark:text-slate-500">Email</p>
                      <p className="truncate text-sm font-semibold text-slate-700 transition group-hover:text-indigo-600 dark:text-slate-200">{info.contact_email}</p>
                    </div>
                    <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 transition group-hover:text-indigo-400" />
                  </a>
                )}
                {info?.contact_phone && (
                  <a href={`tel:${info.contact_phone}`} className="group flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100/60 text-emerald-600 transition group-hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400">
                      <Phone size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-400 dark:text-slate-500">Phone</p>
                      <p className="truncate text-sm font-semibold text-slate-700 transition group-hover:text-emerald-600 dark:text-slate-200">{info.contact_phone}</p>
                    </div>
                    <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 transition group-hover:text-emerald-400" />
                  </a>
                )}
                {info?.contact_address && (
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100/60 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
                      <MapPin size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-400 dark:text-slate-500">Address</p>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{info.contact_address}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Platform Support Link */}
            <Link
              to="/contact"
              className={`group flex items-center gap-3 px-5 py-4 transition hover:bg-white/60 dark:hover:bg-slate-800/50 ${GLASS_SM}`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100/60 text-blue-600 transition group-hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400">
                <Headphones size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-700 transition group-hover:text-blue-600 dark:text-slate-200">Platform Support</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">For technical issues or account help</p>
              </div>
              <ExternalLink size={13} className="shrink-0 text-slate-300 transition group-hover:text-blue-400" />
            </Link>
          </div>
        )}
      </div>

      {/* Platform support fallback */}
      {!hasContactInfo && (
        <p className="text-xs font-medium text-slate-600 drop-shadow-sm dark:text-slate-400">
          Need platform help?{" "}
          <Link to="/contact" className="font-semibold text-blue-600 underline underline-offset-2 hover:text-blue-700">
            Contact Foulpraisal Support
          </Link>
        </p>
      )}
    </div>
  );
}
