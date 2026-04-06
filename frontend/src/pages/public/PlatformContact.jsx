/**
 * PlatformContact — Platform-level contact page (no org scope).
 * Two-column layout: form (left) + support info card (right), matching internal Contact.jsx style.
 */
import { useState, useEffect } from "react";
import {
  Mail, Phone, Send, CheckCircle, AlertTriangle,
  MessageSquare, User, Tag, ExternalLink, Clock,
} from "lucide-react";
import { getPublicPlatformContact, submitPublicPlatformContact } from "../../api/publicApi";

/* WhatsApp SVG icon */
function WhatsAppIcon({ size = 16, className = "" }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

const GLASS = "rounded-2xl border border-slate-200/60 bg-white/85 shadow-lg shadow-black/[0.06] backdrop-blur-xl dark:border-slate-700/60 dark:bg-slate-900/85 dark:shadow-black/25";
const GLASS_SM = "rounded-xl border border-slate-200/60 bg-white/80 shadow-sm backdrop-blur-xl dark:border-slate-700/60 dark:bg-slate-900/80";

const INPUT_CLS =
  "w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 transition dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-blue-500";
const INPUT_ERR =
  "w-full rounded-lg border border-red-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-400/20 transition dark:border-red-600 dark:bg-slate-700 dark:text-slate-200 dark:placeholder:text-slate-500";

const INITIAL = { name: "", email: "", subject: "", category: "", message: "" };

export default function PlatformContact() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    getPublicPlatformContact()
      .then((r) => setInfo(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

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
      const res = await submitPublicPlatformContact(form);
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

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  const categories = info?.categories || [];
  const support = info ? { email: info.support_email, phone: info.support_phone, whatsapp: info.support_whatsapp } : null;
  const hasSupport = support?.email || support?.phone || support?.whatsapp;

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <section className="pt-4 sm:pt-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)] sm:text-3xl">
          Contact Foulpraisal Support
        </h1>
        <p className="mt-1 max-w-2xl text-sm font-medium text-slate-600 [text-shadow:_0_1px_4px_rgb(255_255_255_/_50%)] dark:text-white/70 dark:[text-shadow:_0_1px_4px_rgb(0_0_0_/_30%)]">
          For platform bugs, technical support, feature requests, or account issues.
        </p>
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
      <div className={`grid grid-cols-1 gap-6 items-start ${hasSupport ? "xl:grid-cols-[1fr_340px]" : ""}`}>
        {/* Contact Form */}
        <form onSubmit={handleSubmit} className={GLASS}>
          <div className="border-b border-slate-200/30 px-5 py-4 dark:border-slate-700/30 sm:px-6">
            <h3 className="text-lg font-bold text-slate-800 dark:text-white">Send us a message</h3>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              For platform bugs, technical support, feature requests, or account issues.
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
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-7 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-blue-500 hover:shadow-xl hover:shadow-blue-600/30 active:scale-[0.97] disabled:opacity-50"
              >
                <Send size={16} />
                {submitting ? "Sending..." : "Send Message"}
              </button>
            </div>
          </div>
        </form>

        {/* ── Sidebar: Support Info ── */}
        {hasSupport && (
          <div className="space-y-5">
            {/* Support channels */}
            <div className={GLASS}>
              <div className="border-b border-slate-200/30 px-5 py-4 dark:border-slate-700/30">
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">Foulpraisal Support</h3>
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">Reach out directly via any channel</p>
              </div>
              <div className="space-y-3.5 px-5 py-4">
                {support.email && (
                  <a href={`mailto:${support.email}`} className="group flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 transition group-hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400">
                      <Mail size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Email</p>
                      <p className="truncate text-sm font-semibold text-slate-700 transition group-hover:text-blue-600 dark:text-slate-200">{support.email}</p>
                    </div>
                    <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 transition group-hover:text-blue-400" />
                  </a>
                )}
                {support.phone && (
                  <a href={`tel:${support.phone.replace(/\s/g, "")}`} className="group flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 transition group-hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400">
                      <Phone size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Phone</p>
                      <p className="truncate text-sm font-semibold text-slate-700 transition group-hover:text-emerald-600 dark:text-slate-200">{support.phone}</p>
                    </div>
                    <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 transition group-hover:text-emerald-400" />
                  </a>
                )}
                {support.whatsapp && (
                  <a
                    href={`https://wa.me/${support.whatsapp.replace(/[^0-9]/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-3"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-600 transition group-hover:bg-green-100 dark:bg-green-900/30 dark:text-green-400">
                      <WhatsAppIcon size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">WhatsApp</p>
                      <p className="truncate text-sm font-semibold text-slate-700 transition group-hover:text-green-600 dark:text-slate-200">{support.whatsapp}</p>
                    </div>
                    <ExternalLink size={13} className="ml-auto shrink-0 text-slate-300 transition group-hover:text-green-400" />
                  </a>
                )}
              </div>
            </div>

            {/* Support tips */}
            <div className={GLASS_SM}>
              <div className="space-y-3 px-5 py-4">
                <div className="flex items-center gap-2">
                  <Clock size={15} className="text-slate-400" />
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-white">Support Info</h3>
                </div>
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">Response time:</span> Usually within 24–48 hours
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Best for bug reports, technical support, and feature feedback
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      For urgent issues, use{" "}
                      {support?.whatsapp && (
                        <>
                          <a
                            href={`https://wa.me/${support.whatsapp.replace(/[^0-9]/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-green-600 underline underline-offset-2 hover:text-green-700"
                          >
                            WhatsApp
                          </a>{" "}
                          or{" "}
                        </>
                      )}
                      <a
                        href={`tel:${support?.phone?.replace(/\s/g, "")}`}
                        className="font-semibold text-emerald-600 underline underline-offset-2 hover:text-emerald-700"
                      >
                        phone
                      </a>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
