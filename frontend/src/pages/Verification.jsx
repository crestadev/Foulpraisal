import { useEffect, useState, useRef } from "react";
import {
  ShieldCheck,
  Clock,
  XCircle,
  Upload,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Mail,
  Settings,
} from "lucide-react";
import { Link } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import { getVerificationStatus, submitVerification } from "../api/organization";

const ORG_TYPES = [
  "Football Club",
  "Sports Academy",
  "School / University",
  "Tournament Organizer",
  "Referee Committee",
  "Sports Association",
  "Other",
];

export default function Verification() {
  const { user, refreshUser } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);

  const loadStatus = () => {
    setLoading(true);
    setFetchError(false);
    getVerificationStatus()
      .then(({ data }) => setStatus(data))
      .catch(() => setFetchError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadStatus(); }, []);

  if (loading) {
    return (
      <>
        <Header title="Organization Verification" />
        <PageContainer>
          <div className="flex justify-center py-20">
            <Loader2 size={28} className="animate-spin text-blue-600" />
          </div>
        </PageContainer>
      </>
    );
  }

  // Determine status: use fetched data, fallback to user context, then default to "draft"
  const vs = status?.verification_status || user?.organization_verification_status || "draft";
  const rejectionReason = status?.rejection_reason || "";

  return (
    <>
      <Header title="Organization Verification" />
      <PageContainer className="space-y-6">
        {/* Error fetching status */}
        {fetchError && !status && (
          <div className="flex items-start gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 dark:border-red-800/50 dark:bg-red-900/20">
            <AlertTriangle size={24} className="mt-0.5 text-red-500" />
            <div>
              <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">Unable to load verification status</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                There was a problem connecting to the server. You can still fill out the form below.
              </p>
              <button onClick={loadStatus} className="mt-2 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Status banner */}
        <StatusBanner status={vs} rejectionReason={rejectionReason} />

        {/* Verified state */}
        {vs === "verified" && <VerifiedCard />}

        {/* Pending state */}
        {vs === "pending_verification" && (
          <PendingCard latestRequest={status?.latest_request} />
        )}

        {/* Draft or rejected — show/allow submission */}
        {(vs === "draft" || vs === "rejected") && (
          <VerificationForm
            status={status}
            onSubmitted={() => {
              loadStatus();
              refreshUser();
            }}
          />
        )}

        {/* Quick links */}
        <div className="flex flex-wrap gap-3">
          <Link
            to="/app/contact"
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Mail size={14} /> Contact Support
          </Link>
          <Link
            to="/app/settings"
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Settings size={14} /> Settings
          </Link>
        </div>
      </PageContainer>
    </>
  );
}

// ── Status Banner ───────────────────────────────────────────────

function StatusBanner({ status, rejectionReason }) {
  const config = {
    draft: {
      icon: AlertTriangle,
      color: "border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-900/20",
      iconColor: "text-amber-600 dark:text-amber-400",
      title: "Verification Required",
      message: "Your organization must be verified before full access is enabled. Complete the form below to submit your verification request.",
    },
    pending_verification: {
      icon: Clock,
      color: "border-blue-200 bg-blue-50 dark:border-blue-800/50 dark:bg-blue-900/20",
      iconColor: "text-blue-600 dark:text-blue-400",
      title: "Verification Under Review",
      message: "Your verification request is under review. You'll gain full access once approved.",
    },
    verified: {
      icon: CheckCircle2,
      color: "border-green-200 bg-green-50 dark:border-green-800/50 dark:bg-green-900/20",
      iconColor: "text-green-600 dark:text-green-400",
      title: "Organization Verified",
      message: "Your organization is verified and fully active.",
    },
    rejected: {
      icon: XCircle,
      color: "border-red-200 bg-red-50 dark:border-red-800/50 dark:bg-red-900/20",
      iconColor: "text-red-600 dark:text-red-400",
      title: "Verification Rejected",
      message: "Verification was rejected. Please review the reason and resubmit.",
    },
  };

  const c = config[status] || config.draft;
  const Icon = c.icon;

  return (
    <div className={`flex items-start gap-4 rounded-2xl border p-5 ${c.color}`}>
      <div className={`mt-0.5 ${c.iconColor}`}>
        <Icon size={24} />
      </div>
      <div>
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">{c.title}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{c.message}</p>
        {status === "rejected" && rejectionReason && (
          <div className="mt-3 rounded-lg border border-red-200 bg-white px-4 py-3 dark:border-red-800 dark:bg-slate-800">
            <p className="text-xs font-semibold text-red-600 dark:text-red-400 mb-1">Rejection Reason:</p>
            <p className="text-sm text-slate-700 dark:text-slate-300">{rejectionReason}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Verified Card ───────────────────────────────────────────────

function VerifiedCard() {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-green-200 bg-white py-12 text-center dark:border-green-800/50 dark:bg-slate-800">
      <ShieldCheck size={48} className="text-green-500" />
      <div>
        <p className="text-lg font-bold text-slate-800 dark:text-slate-100">All set!</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Your organization has full access to all features.
        </p>
      </div>
      <Link to="/app/dashboard" className="btn-primary px-6">
        Go to Dashboard
      </Link>
    </div>
  );
}

// ── Pending Card ────────────────────────────────────────────────

function PendingCard({ latestRequest }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-700">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Submission Details</h3>
      </div>
      <div className="px-6 py-5 space-y-3">
        {latestRequest ? (
          <>
            <InfoRow label="Type" value={latestRequest.organization_type} />
            <InfoRow label="Contact Email" value={latestRequest.contact_email} />
            {latestRequest.contact_phone && <InfoRow label="Phone" value={latestRequest.contact_phone} />}
            {latestRequest.address && <InfoRow label="Address" value={latestRequest.address} />}
            {latestRequest.website && <InfoRow label="Website" value={latestRequest.website} />}
            <InfoRow label="Submitted" value={new Date(latestRequest.created_at).toLocaleDateString()} />
            {latestRequest.proof_document_url && (
              <div className="flex items-center gap-2 text-sm">
                <FileText size={14} className="text-slate-400" />
                <a
                  href={latestRequest.proof_document_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  View proof document
                </a>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-400">No submission details available.</p>
        )}
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <span className="w-28 shrink-0 text-slate-400 dark:text-slate-500">{label}</span>
      <span className="text-slate-700 dark:text-slate-300">{value}</span>
    </div>
  );
}

// ── Verification Form ───────────────────────────────────────────

function VerificationForm({ status, onSubmitted }) {
  const [orgType, setOrgType] = useState(
    status?.latest_request?.organization_type || "",
  );
  const [contactEmail, setContactEmail] = useState(
    status?.latest_request?.contact_email || "",
  );
  const [contactPhone, setContactPhone] = useState(
    status?.latest_request?.contact_phone || "",
  );
  const [address, setAddress] = useState(
    status?.latest_request?.address || "",
  );
  const [website, setWebsite] = useState(
    status?.latest_request?.website || "",
  );
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const fileRef = useRef(null);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!orgType || !contactEmail || !file) {
      setError("Organization type, contact email, and proof document are required.");
      return;
    }

    const formData = new FormData();
    formData.append("organization_type", orgType);
    formData.append("contact_email", contactEmail);
    if (contactPhone.trim()) formData.append("contact_phone", contactPhone.trim());
    if (address.trim()) formData.append("address", address.trim());
    if (website.trim()) formData.append("website", website.trim());
    if (notes.trim()) formData.append("notes", notes.trim());
    formData.append("proof_document", file);

    setSaving(true);
    setError("");
    try {
      await submitVerification(formData);
      setSubmitted(true);
      onSubmitted();
    } catch (err) {
      const detail = err.response?.data;
      if (typeof detail === "object") {
        const messages = Object.entries(detail)
          .map(([key, val]) => {
            const msg = Array.isArray(val) ? val[0] : val;
            return typeof msg === "string" ? msg : null;
          })
          .filter(Boolean);
        setError(messages.join(" ") || "Submission failed.");
      } else {
        setError("Submission failed. Please try again.");
      }
    }
    setSaving(false);
  };

  if (submitted) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-green-200 bg-white py-12 text-center dark:border-green-800/50 dark:bg-slate-800">
        <CheckCircle2 size={48} className="text-green-500" />
        <div>
          <p className="text-lg font-bold text-slate-800 dark:text-slate-100">Verification Request Submitted</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Your request is now under review. You will gain full access once approved.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-700">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
          {status?.verification_status === "rejected" ? "Resubmit Verification" : "Submit Verification Request"}
        </h3>
        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
          Provide your organization details and a supporting proof document.
        </p>
      </div>

      <div className="px-6 py-5 space-y-4">
        {/* Organization Type */}
        <div>
          <label className="app-label">Organization Type *</label>
          <select
            value={orgType}
            onChange={(e) => setOrgType(e.target.value)}
            className="app-input"
          >
            <option value="">Select type…</option>
            {ORG_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        {/* Contact Email */}
        <div>
          <label className="app-label">Contact Email *</label>
          <input
            type="email"
            className="app-input"
            placeholder="admin@yourorg.com"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
        </div>

        {/* Contact Phone */}
        <div>
          <label className="app-label">Contact Phone</label>
          <input
            type="text"
            className="app-input"
            placeholder="+977-…"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
          />
        </div>

        {/* Address */}
        <div>
          <label className="app-label">Address</label>
          <input
            type="text"
            className="app-input"
            placeholder="City, Country"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        {/* Website */}
        <div>
          <label className="app-label">Website / Reference Link (Optional)</label>
          <input
            type="text"
            className="app-input"
            placeholder="https://yourorg.com"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        {/* Proof Document */}
        <div>
          <label className="app-label">Proof Document *</label>
          <p className="mb-2 text-xs text-slate-400 dark:text-slate-500">
            Upload a club letter, registration certificate, or similar document (PDF, JPG, PNG, WebP — max 5 MB).
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="btn-secondary px-4 py-2 text-xs"
            >
              <Upload size={14} /> {file ? "Change File" : "Choose File"}
            </button>
            {file && (
              <span className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                {file.name}
              </span>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>

        {/* Notes */}
        <div>
          <label className="app-label">Additional Notes</label>
          <textarea
            className="app-input min-h-[80px]"
            placeholder="Any additional context for the reviewer…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {error && (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        )}
      </div>

      <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4 dark:border-slate-700">
        <button
          type="submit"
          disabled={saving}
          className="btn-primary px-6"
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <ShieldCheck size={14} />
          )}
          {status?.verification_status === "rejected" ? "Resubmit" : "Submit for Verification"}
        </button>
      </div>
    </form>
  );
}
